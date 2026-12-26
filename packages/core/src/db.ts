import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  DEFAULT_SETTINGS,
  SEED_GARDEN_BEDS,
  SEED_KNOWLEDGE,
  SEED_MEMBERS,
  SEED_PLAYBOOKS,
  SEED_RECIPES,
  SEED_SUPPLIES,
} from './seeds.js';
import type {
  ActivityLogEntry,
  AppSettings,
  GardenBed,
  HouseholdMember,
  KnowledgeArticle,
  PlaybookHorizon,
  PlaybookStep,
  ReadinessTask,
  StapleRecipe,
  SupplyItem,
} from './types.js';

export class RainShadowStore {
  private db: DatabaseSync;
  public readonly dbPath: string;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    this.initSchema();
    this.seedIfEmpty();
    this.syncBuiltInSeeds();
  }

  close(): void {
    this.db.close();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS supplies (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        location TEXT NOT NULL,
        quantity REAL NOT NULL,
        unit TEXT NOT NULL,
        kcal_per_unit REAL NOT NULL DEFAULT 0,
        protein_g_per_unit REAL NOT NULL DEFAULT 0,
        fat_g_per_unit REAL NOT NULL DEFAULT 0,
        carbs_g_per_unit REAL NOT NULL DEFAULT 0,
        water_gallons_per_unit REAL NOT NULL DEFAULT 0,
        expires_at TEXT,
        notes TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS household_members (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        role TEXT NOT NULL,
        daily_kcal_target REAL NOT NULL,
        daily_water_gallons REAL NOT NULL,
        activity_level TEXT NOT NULL,
        blood_type TEXT NOT NULL DEFAULT '',
        allergies TEXT NOT NULL DEFAULT '',
        medications TEXT NOT NULL DEFAULT '',
        chronic_conditions TEXT NOT NULL DEFAULT '',
        tetanus_date TEXT NOT NULL DEFAULT '',
        emergency_contact TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS manual_tasks (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        detail TEXT NOT NULL DEFAULT '',
        priority TEXT NOT NULL DEFAULT 'medium',
        completed INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS playbook_steps (
        id TEXT PRIMARY KEY,
        horizon TEXT NOT NULL,
        phase_label TEXT NOT NULL,
        title TEXT NOT NULL,
        detail TEXT NOT NULL,
        category TEXT NOT NULL,
        sort_order INTEGER NOT NULL,
        completed INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS knowledge_articles (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        is_fast_card INTEGER NOT NULL DEFAULT 0,
        summary TEXT NOT NULL,
        steps_json TEXT NOT NULL,
        content TEXT NOT NULL,
        source_attribution TEXT NOT NULL,
        license TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE VIRTUAL TABLE IF NOT EXISTS knowledge_fts USING fts5(
        id UNINDEXED,
        title,
        summary,
        content,
        category
      );

      CREATE TABLE IF NOT EXISTS recipes (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        fuel_method TEXT NOT NULL,
        prep_minutes INTEGER NOT NULL,
        servings INTEGER NOT NULL,
        kcal_per_serving INTEGER NOT NULL,
        ingredients_json TEXT NOT NULL,
        substitutions_json TEXT NOT NULL,
        steps_json TEXT NOT NULL,
        tags_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS garden_beds (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        bed_type TEXT NOT NULL,
        crop_name TEXT NOT NULL,
        plant_family TEXT NOT NULL,
        planted_at TEXT NOT NULL,
        days_to_maturity INTEGER NOT NULL,
        watering_interval_days INTEGER NOT NULL,
        last_watered_at TEXT NOT NULL,
        feeding_interval_days INTEGER NOT NULL,
        last_fed_at TEXT NOT NULL,
        feeding_notes TEXT NOT NULL DEFAULT '',
        companion_crops TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'growing',
        notes TEXT NOT NULL DEFAULT ''
      );

      CREATE TABLE IF NOT EXISTS activity_log (
        id TEXT PRIMARY KEY,
        message TEXT NOT NULL,
        category TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `);
  }

  private seedIfEmpty(): void {
    const countSettings = (
      this.db.prepare('SELECT COUNT(*) as c FROM settings').get() as { c: number }
    ).c;
    if (countSettings === 0) {
      this.saveSettings(DEFAULT_SETTINGS);
    }

    const countPlaybooks = (
      this.db.prepare('SELECT COUNT(*) as c FROM playbook_steps').get() as { c: number }
    ).c;
    if (countPlaybooks === 0) {
      const stmt = this.db.prepare(`
        INSERT INTO playbook_steps (id, horizon, phase_label, title, detail, category, sort_order, completed)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const p of SEED_PLAYBOOKS) {
        stmt.run(p.id, p.horizon, p.phaseLabel, p.title, p.detail, p.category, p.sortOrder, p.completed ? 1 : 0);
      }
    }

    const countKnowledge = (
      this.db.prepare('SELECT COUNT(*) as c FROM knowledge_articles').get() as { c: number }
    ).c;
    if (countKnowledge === 0) {
      for (const a of SEED_KNOWLEDGE) {
        this.upsertKnowledgeArticle(a);
      }
    }

    const countRecipes = (
      this.db.prepare('SELECT COUNT(*) as c FROM recipes').get() as { c: number }
    ).c;
    if (countRecipes === 0) {
      const stmt = this.db.prepare(`
        INSERT INTO recipes (id, title, fuel_method, prep_minutes, servings, kcal_per_serving, ingredients_json, substitutions_json, steps_json, tags_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const r of SEED_RECIPES) {
        stmt.run(
          r.id,
          r.title,
          r.fuelMethod,
          r.prepMinutes,
          r.servings,
          r.kcalPerServing,
          JSON.stringify(r.ingredients),
          JSON.stringify(r.substitutions),
          JSON.stringify(r.steps),
          JSON.stringify(r.tags)
        );
      }
    }

    const countSupplies = (
      this.db.prepare('SELECT COUNT(*) as c FROM supplies').get() as { c: number }
    ).c;
    if (countSupplies === 0) {
      for (const s of SEED_SUPPLIES) {
        this.upsertSupply(s);
      }
    }

    const countMembers = (
      this.db.prepare('SELECT COUNT(*) as c FROM household_members').get() as { c: number }
    ).c;
    if (countMembers === 0) {
      for (const m of SEED_MEMBERS) {
        this.upsertMember(m);
      }
    }

    const countBeds = (
      this.db.prepare('SELECT COUNT(*) as c FROM garden_beds').get() as { c: number }
    ).c;
    if (countBeds === 0) {
      for (const b of SEED_GARDEN_BEDS) {
        this.upsertGardenBed(b);
      }
    }

    const countLogs = (
      this.db.prepare('SELECT COUNT(*) as c FROM activity_log').get() as { c: number }
    ).c;
    if (countLogs === 0) {
      this.logActivity('Initialized RainShadow local database (Seattle / Zone 8b defaults).', 'system');
    }
  }

  /**
   * Additively inserts newly added built-in playbook steps and knowledge articles
   * into existing user databases without overwriting user edits or completion state.
   */
  private syncBuiltInSeeds(): void {
    const insertPlaybook = this.db.prepare(`
      INSERT OR IGNORE INTO playbook_steps (id, horizon, phase_label, title, detail, category, sort_order, completed)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const p of SEED_PLAYBOOKS) {
      insertPlaybook.run(
        p.id,
        p.horizon,
        p.phaseLabel,
        p.title,
        p.detail,
        p.category,
        p.sortOrder,
        p.completed ? 1 : 0
      );
    }

    const existsArticle = this.db.prepare('SELECT 1 FROM knowledge_articles WHERE id = ?');
    for (const a of SEED_KNOWLEDGE) {
      if (!existsArticle.get(a.id)) {
        this.upsertKnowledgeArticle(a);
      }
    }
  }

  // --- Settings ---
  getSettings(): AppSettings {
    const rows = this.db.prepare('SELECT key, value FROM settings').all() as {
      key: string;
      value: string;
    }[];
    const map = new Map(rows.map((r) => [r.key, r.value]));
    return {
      regionName: map.get('regionName') ?? DEFAULT_SETTINGS.regionName,
      hardinessZone: map.get('hardinessZone') ?? DEFAULT_SETTINGS.hardinessZone,
      lastFrostDate: map.get('lastFrostDate') ?? DEFAULT_SETTINGS.lastFrostDate,
      firstFrostDate: map.get('firstFrostDate') ?? DEFAULT_SETTINGS.firstFrostDate,
      rationingTier: (map.get('rationingTier') as AppSettings['rationingTier']) ?? DEFAULT_SETTINGS.rationingTier,
      airGapMode: map.get('airGapMode') === 'true',
      redNightMode: map.get('redNightMode') === 'true',
      radioModel: map.get('radioModel') ?? DEFAULT_SETTINGS.radioModel,
      gmrsCallsign: map.get('gmrsCallsign') ?? DEFAULT_SETTINGS.gmrsCallsign,
      gmrsExpiration: map.get('gmrsExpiration') ?? DEFAULT_SETTINGS.gmrsExpiration,
    };
  }

  saveSettings(partial: Partial<AppSettings>): AppSettings {
    const merged = { ...this.getSettings(), ...partial };
    const stmt = this.db.prepare(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    );
    for (const [k, v] of Object.entries(merged)) {
      stmt.run(k, String(v));
    }
    return merged;
  }

  // --- Supplies ---
  listSupplies(): SupplyItem[] {
    const rows = this.db.prepare('SELECT * FROM supplies ORDER BY category, name').all() as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      category: r.category as SupplyItem['category'],
      location: String(r.location),
      quantity: Number(r.quantity),
      unit: String(r.unit),
      kcalPerUnit: Number(r.kcal_per_unit),
      proteinGPerUnit: Number(r.protein_g_per_unit),
      fatGPerUnit: Number(r.fat_g_per_unit),
      carbsGPerUnit: Number(r.carbs_g_per_unit),
      waterGallonsPerUnit: Number(r.water_gallons_per_unit),
      expiresAt: r.expires_at ? String(r.expires_at) : null,
      notes: String(r.notes ?? ''),
      updatedAt: String(r.updated_at),
    }));
  }

  upsertSupply(item: SupplyItem): SupplyItem {
    const updatedAt = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO supplies (
          id, name, category, location, quantity, unit, kcal_per_unit,
          protein_g_per_unit, fat_g_per_unit, carbs_g_per_unit, water_gallons_per_unit,
          expires_at, notes, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name=excluded.name, category=excluded.category, location=excluded.location,
          quantity=excluded.quantity, unit=excluded.unit, kcal_per_unit=excluded.kcal_per_unit,
          protein_g_per_unit=excluded.protein_g_per_unit, fat_g_per_unit=excluded.fat_g_per_unit,
          carbs_g_per_unit=excluded.carbs_g_per_unit, water_gallons_per_unit=excluded.water_gallons_per_unit,
          expires_at=excluded.expires_at, notes=excluded.notes, updated_at=excluded.updated_at`
      )
      .run(
        item.id,
        item.name,
        item.category,
        item.location,
        item.quantity,
        item.unit,
        item.kcalPerUnit,
        item.proteinGPerUnit,
        item.fatGPerUnit,
        item.carbsGPerUnit,
        item.waterGallonsPerUnit,
        item.expiresAt,
        item.notes,
        updatedAt
      );
    return { ...item, updatedAt };
  }

  deleteSupply(id: string): void {
    this.db.prepare('DELETE FROM supplies WHERE id = ?').run(id);
  }

  // --- Household Members ---
  listMembers(): HouseholdMember[] {
    const rows = this.db.prepare('SELECT * FROM household_members ORDER BY name').all() as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      role: r.role as HouseholdMember['role'],
      dailyKcalTarget: Number(r.daily_kcal_target),
      dailyWaterGallons: Number(r.daily_water_gallons),
      activityLevel: r.activity_level as HouseholdMember['activityLevel'],
      bloodType: String(r.blood_type ?? ''),
      allergies: String(r.allergies ?? ''),
      medications: String(r.medications ?? ''),
      chronicConditions: String(r.chronic_conditions ?? ''),
      tetanusDate: String(r.tetanus_date ?? ''),
      emergencyContact: String(r.emergency_contact ?? ''),
      notes: String(r.notes ?? ''),
      updatedAt: String(r.updated_at),
    }));
  }

  upsertMember(m: HouseholdMember): HouseholdMember {
    const updatedAt = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO household_members (
          id, name, role, daily_kcal_target, daily_water_gallons, activity_level,
          blood_type, allergies, medications, chronic_conditions, tetanus_date,
          emergency_contact, notes, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name=excluded.name, role=excluded.role, daily_kcal_target=excluded.daily_kcal_target,
          daily_water_gallons=excluded.daily_water_gallons, activity_level=excluded.activity_level,
          blood_type=excluded.blood_type, allergies=excluded.allergies, medications=excluded.medications,
          chronic_conditions=excluded.chronic_conditions, tetanus_date=excluded.tetanus_date,
          emergency_contact=excluded.emergency_contact, notes=excluded.notes, updated_at=excluded.updated_at`
      )
      .run(
        m.id,
        m.name,
        m.role,
        m.dailyKcalTarget,
        m.dailyWaterGallons,
        m.activityLevel,
        m.bloodType,
        m.allergies,
        m.medications,
        m.chronicConditions,
        m.tetanusDate,
        m.emergencyContact,
        m.notes,
        updatedAt
      );
    return { ...m, updatedAt };
  }

  deleteMember(id: string): void {
    this.db.prepare('DELETE FROM household_members WHERE id = ?').run(id);
  }

  // --- Manual Tasks ---
  listManualTasks(): ReadinessTask[] {
    const rows = this.db.prepare('SELECT * FROM manual_tasks ORDER BY completed ASC, rowid DESC').all() as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      title: String(r.title),
      detail: String(r.detail ?? ''),
      source: 'manual',
      priority: (r.priority as ReadinessTask['priority']) ?? 'medium',
      completed: Number(r.completed) === 1,
      autoGenerated: false,
    }));
  }

  upsertManualTask(task: { id: string; title: string; detail?: string; priority?: 'high' | 'medium' | 'low'; completed?: boolean }): void {
    this.db
      .prepare(
        `INSERT INTO manual_tasks (id, title, detail, priority, completed)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           title=excluded.title, detail=excluded.detail, priority=excluded.priority, completed=excluded.completed`
      )
      .run(task.id, task.title, task.detail ?? '', task.priority ?? 'medium', task.completed ? 1 : 0);
  }

  deleteManualTask(id: string): void {
    this.db.prepare('DELETE FROM manual_tasks WHERE id = ?').run(id);
  }

  // --- Playbooks ---
  listPlaybooks(horizon?: PlaybookHorizon): PlaybookStep[] {
    const rows = (
      horizon
        ? this.db.prepare('SELECT * FROM playbook_steps WHERE horizon = ? ORDER BY sort_order').all(horizon)
        : this.db.prepare('SELECT * FROM playbook_steps ORDER BY horizon, sort_order').all()
    ) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      horizon: r.horizon as PlaybookHorizon,
      phaseLabel: String(r.phase_label),
      title: String(r.title),
      detail: String(r.detail),
      category: String(r.category),
      sortOrder: Number(r.sort_order),
      completed: Number(r.completed) === 1,
    }));
  }

  togglePlaybookStep(id: string, completed: boolean): void {
    this.db.prepare('UPDATE playbook_steps SET completed = ? WHERE id = ?').run(completed ? 1 : 0, id);
  }

  // --- Knowledge & FTS5 Search ---
  listKnowledge(category?: string): KnowledgeArticle[] {
    const rows = (
      category
        ? this.db.prepare('SELECT * FROM knowledge_articles WHERE category = ? ORDER BY is_fast_card DESC, title').all(category)
        : this.db.prepare('SELECT * FROM knowledge_articles ORDER BY is_fast_card DESC, category, title').all()
    ) as Record<string, unknown>[];
    return rows.map(this.mapKnowledgeRow);
  }

  searchKnowledge(query: string): KnowledgeArticle[] {
    const tokens = query.match(/[a-zA-Z0-9_]+/g) ?? [];
    if (tokens.length === 0) return this.listKnowledge();

    const ftsQuery = tokens
      .slice(0, 12)
      .map((w) => `"${w}"*`)
      .join(' OR ');

    try {
      const rows = this.db
        .prepare(
          `SELECT ka.* FROM knowledge_fts fts
           JOIN knowledge_articles ka ON ka.id = fts.id
           WHERE knowledge_fts MATCH ?
           ORDER BY bm25(knowledge_fts)
           LIMIT 40`
        )
        .all(ftsQuery) as Record<string, unknown>[];
      return rows.map(this.mapKnowledgeRow);
    } catch {
      const likeTerm = `%${tokens.join('%')}%`;
      const rows = this.db
        .prepare(
          `SELECT * FROM knowledge_articles
           WHERE title LIKE ? OR summary LIKE ? OR content LIKE ?
           LIMIT 40`
        )
        .all(likeTerm, likeTerm, likeTerm) as Record<string, unknown>[];
      return rows.map(this.mapKnowledgeRow);
    }
  }

  upsertKnowledgeArticle(a: KnowledgeArticle): KnowledgeArticle {
    const updatedAt = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO knowledge_articles (
          id, title, category, is_fast_card, summary, steps_json, content, source_attribution, license, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title=excluded.title, category=excluded.category, is_fast_card=excluded.is_fast_card,
          summary=excluded.summary, steps_json=excluded.steps_json, content=excluded.content,
          source_attribution=excluded.source_attribution, license=excluded.license, updated_at=excluded.updated_at`
      )
      .run(
        a.id,
        a.title,
        a.category,
        a.isFastCard ? 1 : 0,
        a.summary,
        JSON.stringify(a.steps),
        a.content,
        a.sourceAttribution,
        a.license,
        updatedAt
      );

    this.db.prepare('DELETE FROM knowledge_fts WHERE id = ?').run(a.id);
    this.db
      .prepare('INSERT INTO knowledge_fts (id, title, summary, content, category) VALUES (?, ?, ?, ?, ?)')
      .run(a.id, a.title, a.summary, `${a.steps.join(' ')} ${a.content}`, a.category);

    return { ...a, updatedAt };
  }

  private mapKnowledgeRow(r: Record<string, unknown>): KnowledgeArticle {
    return {
      id: String(r.id),
      title: String(r.title),
      category: r.category as KnowledgeArticle['category'],
      isFastCard: Number(r.is_fast_card) === 1,
      summary: String(r.summary),
      steps: JSON.parse(String(r.steps_json || '[]')),
      content: String(r.content),
      sourceAttribution: String(r.source_attribution),
      license: String(r.license),
      updatedAt: String(r.updated_at),
    };
  }

  // --- Recipes ---
  listRecipes(): StapleRecipe[] {
    const rows = this.db.prepare('SELECT * FROM recipes ORDER BY title').all() as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      title: String(r.title),
      fuelMethod: r.fuel_method as StapleRecipe['fuelMethod'],
      prepMinutes: Number(r.prep_minutes),
      servings: Number(r.servings),
      kcalPerServing: Number(r.kcal_per_serving),
      ingredients: JSON.parse(String(r.ingredients_json || '[]')),
      substitutions: JSON.parse(String(r.substitutions_json || '[]')),
      steps: JSON.parse(String(r.steps_json || '[]')),
      tags: JSON.parse(String(r.tags_json || '[]')),
    }));
  }

  // --- Garden Beds ---
  listGardenBeds(): GardenBed[] {
    const rows = this.db.prepare('SELECT * FROM garden_beds ORDER BY name').all() as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      bedType: r.bed_type as GardenBed['bedType'],
      cropName: String(r.crop_name),
      plantFamily: String(r.plant_family),
      plantedAt: String(r.planted_at),
      daysToMaturity: Number(r.days_to_maturity),
      wateringIntervalDays: Number(r.watering_interval_days),
      lastWateredAt: String(r.last_watered_at),
      feedingIntervalDays: Number(r.feeding_interval_days),
      lastFedAt: String(r.last_fed_at),
      feedingNotes: String(r.feeding_notes ?? ''),
      companionCrops: String(r.companion_crops ?? ''),
      status: r.status as GardenBed['status'],
      notes: String(r.notes ?? ''),
    }));
  }

  upsertGardenBed(b: GardenBed): GardenBed {
    this.db
      .prepare(
        `INSERT INTO garden_beds (
          id, name, bed_type, crop_name, plant_family, planted_at, days_to_maturity,
          watering_interval_days, last_watered_at, feeding_interval_days, last_fed_at,
          feeding_notes, companion_crops, status, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name=excluded.name, bed_type=excluded.bed_type, crop_name=excluded.crop_name,
          plant_family=excluded.plant_family, planted_at=excluded.planted_at,
          days_to_maturity=excluded.days_to_maturity, watering_interval_days=excluded.watering_interval_days,
          last_watered_at=excluded.last_watered_at, feeding_interval_days=excluded.feeding_interval_days,
          last_fed_at=excluded.last_fed_at, feeding_notes=excluded.feeding_notes,
          companion_crops=excluded.companion_crops, status=excluded.status, notes=excluded.notes`
      )
      .run(
        b.id,
        b.name,
        b.bedType,
        b.cropName,
        b.plantFamily,
        b.plantedAt,
        b.daysToMaturity,
        b.wateringIntervalDays,
        b.lastWateredAt,
        b.feedingIntervalDays,
        b.lastFedAt,
        b.feedingNotes,
        b.companionCrops,
        b.status,
        b.notes
      );
    return b;
  }

  deleteGardenBed(id: string): void {
    this.db.prepare('DELETE FROM garden_beds WHERE id = ?').run(id);
  }

  // --- Activity Log ---
  listActivity(limit: number = 25): ActivityLogEntry[] {
    const rows = this.db
      .prepare('SELECT * FROM activity_log ORDER BY created_at DESC LIMIT ?')
      .all(limit) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      message: String(r.message),
      category: String(r.category),
      createdAt: String(r.created_at),
    }));
  }

  logActivity(message: string, category: string = 'general'): ActivityLogEntry {
    const entry: ActivityLogEntry = {
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      message,
      category,
      createdAt: new Date().toISOString(),
    };
    this.db
      .prepare('INSERT INTO activity_log (id, message, category, created_at) VALUES (?, ?, ?, ?)')
      .run(entry.id, entry.message, entry.category, entry.createdAt);
    return entry;
  }
}

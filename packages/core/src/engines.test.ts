import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  RainShadowStore,
  calculateCommunitySanitation,
  calculateWaterPurification,
  computeProactiveTasks,
  computeRunway,
  fixChirpCsv,
  lintChirpCsv,
  matchRecipesToStock,
} from './index.js';

describe('@rainshadow/core engines', () => {
  it('computes food & water runway across rationing tiers', () => {
    const store = new RainShadowStore(':memory:');
    const supplies = store.listSupplies();
    const members = store.listMembers();

    const normal = computeRunway(supplies, members, 'normal');
    const survival = computeRunway(supplies, members, 'survival');

    assert.ok(normal.waterDays > 0, 'waterDays should be > 0');
    assert.ok(normal.foodDays > 0, 'foodDays should be > 0');
    assert.ok(survival.foodDays > normal.foodDays, 'survival tier should extend food runway');
    store.close();
  });

  it('generates proactive tasks for missing household medical info', () => {
    const store = new RainShadowStore(':memory:');
    const tasks = computeProactiveTasks(
      store.listMembers(),
      store.listSupplies(),
      store.listGardenBeds()
    );
    assert.ok(
      tasks.some((t) => t.source === 'medical' && t.title.includes('Collect medical info')),
      'should flag missing medical profile fields'
    );
    store.close();
  });

  it('calculates CDC bleach drops accurately for clear and cloudy water', () => {
    const clear = calculateWaterPurification(1, 6, false, 200);
    const cloudy = calculateWaterPurification(1, 6, true, 7000);
    assert.equal(clear.bleachDrops, 2);
    assert.equal(clear.boilMinutes, 1);
    assert.equal(cloudy.bleachDrops, 4);
    assert.equal(cloudy.boilMinutes, 3);
  });

  it('lints Baofeng BF-F8HP CHIRP CSV and catches NOAA TSQL and Line A rules', () => {
    const sampleCsv = [
      'Location,Name,Frequency,Duplex,Offset,Tone,rToneFreq,cToneFreq,DtcsCode,DtcsPolarity,Mode,TStep,Skip,Comment',
      '58,NOAA1,162.400000,split,462.612500,TSQL,88.5,88.5,023,NN,FM,5.00,,',
      '41,GMRS 19,462.650000,,5.000000,,88.5,88.5,023,NN,FM,12.50,,',
    ].join('\n');

    const result = lintChirpCsv(sampleCsv, 128);
    assert.equal(result.totalChannels, 2);
    assert.equal(result.freeSlots, 126);
    assert.ok(result.issues.some((i) => i.severity === 'error' && i.message.includes('TSQL')));
    assert.ok(result.issues.some((i) => i.severity === 'warning' && i.message.includes('Duplex=off')));
    assert.ok(result.issues.some((i) => i.message.includes('Line A')));

    const fixed = fixChirpCsv(sampleCsv, { lockLineATx: true });
    assert.ok(fixed.changes.length >= 3);
    assert.equal(
      fixed.lint.issues.filter((i) => i.severity === 'error' || i.severity === 'warning').length,
      0
    );
    assert.ok(fixed.fixedCsv.includes('1,NOAA1,162.400000,off,0.000000,,'));
  });

  it('matches staple recipes against pantry stock and searches FTS5 knowledge', () => {
    const store = new RainShadowStore(':memory:');
    const matches = matchRecipesToStock(
      store.listRecipes(),
      store.listSupplies(),
      store.listGardenBeds()
    );
    assert.ok(matches.length >= 5);
    assert.ok(matches[0].matchPercent >= 50);

    const hits = store.searchKnowledge('tourniquet');
    assert.ok(hits.some((a) => a.id === 'fc-first-aid-march'));

    const huntingHits = store.searchKnowledge('field dressing');
    assert.ok(huntingHits.some((a) => a.id === 'fc-hunting-dressing'));

    const communitySanitationHits = store.searchKnowledge('neighborhood trench latrine');
    assert.ok(communitySanitationHits.some((a) => a.id === 'fc-community-sanitation'));

    // Adversarial FTS5 operators & punctuation must never crash
    assert.doesNotThrow(() => store.searchKnowledge('AND OR NOT () : ^ " * ---'));
    store.close();
  });

  it('calculates WHO/Sphere community sanitation sizing and high water table fallback', () => {
    const trenchPlan = calculateCommunitySanitation(45, 30, false);
    assert.equal(trenchPlan.recommendedSystem, 'deep_trench_latrine');
    assert.equal(trenchPlan.stallsNeeded, 3); // ceil(45 / 20)
    assert.equal(trenchPlan.handwashingStations, 2);
    assert.ok(trenchPlan.trenchLengthFeet !== null && trenchPlan.trenchLengthFeet >= 10);
    assert.ok(trenchPlan.trenchDimensions?.includes('ft long'));

    const highWaterPlan = calculateCommunitySanitation(25, 45, true);
    assert.equal(highWaterPlan.recommendedSystem, 'holding_hub_twin_bucket');
    assert.equal(highWaterPlan.stallsNeeded, 2);
    assert.equal(highWaterPlan.trenchLengthFeet, null);
    assert.equal(highWaterPlan.trenchDimensions, null);
    assert.ok(highWaterPlan.warning.includes('do NOT dig pit latrines'));
  });

  it('additively syncs new built-in seeds into existing databases without resetting user state', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rainshadow-seed-sync-'));
    const dbPath = path.join(tmpDir, 'rainshadow.db');
    try {
      const store1 = new RainShadowStore(dbPath);
      store1.togglePlaybookStep('pb-48-1', true);
      store1.close();

      // Simulate an older DB that did not yet have the new community sanitation article or playbook steps
      const rawDb = new DatabaseSync(dbPath);
      rawDb.prepare('DELETE FROM knowledge_articles WHERE id = ?').run('fc-community-sanitation');
      rawDb.prepare('DELETE FROM knowledge_fts WHERE id = ?').run('fc-community-sanitation');
      rawDb.prepare('DELETE FROM playbook_steps WHERE id = ?').run('pb-1m-7');
      rawDb.close();

      const store2 = new RainShadowStore(dbPath);
      const pb48 = store2.listPlaybooks('48h').find((s) => s.id === 'pb-48-1');
      assert.equal(pb48?.completed, true, 'existing playbook completion state should be preserved');
      assert.ok(
        store2.listPlaybooks('1m').some((s) => s.id === 'pb-1m-7'),
        'missing built-in playbook step should be added'
      );
      assert.ok(
        store2.searchKnowledge('neighborhood sanitation').some((a) => a.id === 'fc-community-sanitation'),
        'missing built-in knowledge article should be added and FTS5-indexed'
      );
      store2.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('sanitizes potential CSV formula injection in CHIRP Name/Comment fields', () => {
    const hostileCsv = [
      'Location,Name,Frequency,Duplex,Offset,Tone,rToneFreq,cToneFreq,DtcsCode,DtcsPolarity,Mode,TStep,Skip,Comment',
      '1,=CMD|calc,146.520000,,0.000000,,88.5,88.5,023,NN,FM,5.00,,@SUM(A1:A2)',
    ].join('\n');

    const fixed = fixChirpCsv(hostileCsv);
    assert.ok(!fixed.fixedCsv.includes(',=CMD'), 'leading = should be stripped');
    assert.ok(!fixed.fixedCsv.includes(',@SUM'), 'leading @ should be stripped');
  });
});

import { useEffect, useState } from 'react';
import { Droplets, Plus, Search, Users } from 'lucide-react';
import { api, type KnowledgeArticle } from '../api';

interface KnowledgeViewProps {
  initialArticleId?: string;
}

const CATEGORIES = [
  { key: '', label: 'All topics' },
  { key: 'first_aid', label: 'First aid' },
  { key: 'water', label: 'Water' },
  { key: 'shelter', label: 'Shelter' },
  { key: 'fire', label: 'Fire' },
  { key: 'sanitation', label: 'Sanitation' },
  { key: 'hunting_game', label: 'Hunting & game' },
  { key: 'radio', label: 'Radio' },
  { key: 'repair', label: 'Repair (iFixit)' },
  { key: 'personal', label: 'Personal vault' },
];

export function KnowledgeView({ initialArticleId }: KnowledgeViewProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [articles, setArticles] = useState<KnowledgeArticle[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(initialArticleId ?? null);
  const [showAdd, setShowAdd] = useState(false);

  // Personal note form
  const [noteTitle, setNoteTitle] = useState('');
  const [noteSummary, setNoteSummary] = useState('');
  const [noteContent, setNoteContent] = useState('');

  // Water calculator state
  const [liters, setLiters] = useState(4);
  const [bleachPct, setBleachPct] = useState<5.25 | 6 | 8.25>(6);
  const [isCloudy, setIsCloudy] = useState(false);
  const [elevation, setElevation] = useState(200);
  const [waterResult, setWaterResult] = useState<{
    liters: number;
    gallons: number;
    bleachDrops: number;
    bleachMl: number;
    waitMinutes: number;
    boilMinutes: number;
    warning: string;
  } | null>(null);

  // Community sanitation planner state
  const [commPeople, setCommPeople] = useState(20);
  const [commDays, setCommDays] = useState(30);
  const [highWaterTable, setHighWaterTable] = useState(false);
  const [sanitationPlan, setSanitationPlan] = useState<{
    people: number;
    days: number;
    highWaterTable: boolean;
    recommendedSystem: 'deep_trench_latrine' | 'holding_hub_twin_bucket';
    systemLabel: string;
    stallsNeeded: number;
    handwashingStations: number;
    dailyUrineGallons: number;
    dailySolidsLbs: number;
    weeklyCoverGallons: number;
    trenchLengthFeet: number | null;
    trenchDimensions: string | null;
    sitingRules: string[];
    warning: string;
  } | null>(null);

  async function load(q: string, cat: string) {
    const list = await api.searchKnowledge(q, cat);
    setArticles(list);
    if (initialArticleId && list.some((a) => a.id === initialArticleId)) {
      setSelectedId(initialArticleId);
    } else if (list.length > 0 && (!selectedId || !list.some((a) => a.id === selectedId))) {
      setSelectedId(list[0].id);
    }
  }

  useEffect(() => {
    load(query, category);
  }, [query, category, initialArticleId]);

  useEffect(() => {
    api.calcWater({ liters, bleachPercent: bleachPct, isCloudy, elevationFeet: elevation }).then(setWaterResult);
  }, [liters, bleachPct, isCloudy, elevation]);

  useEffect(() => {
    api.calcSanitation({ people: commPeople, days: commDays, highWaterTable }).then(setSanitationPlan);
  }, [commPeople, commDays, highWaterTable]);

  const selected = articles.find((a) => a.id === selectedId) ?? articles[0] ?? null;

  async function handleSaveNote(e: React.FormEvent) {
    e.preventDefault();
    if (!noteTitle.trim()) return;
    const saved = await api.saveKnowledge({
      title: noteTitle.trim(),
      category: 'personal',
      summary: noteSummary.trim() || 'Personal offline vault note',
      content: noteContent.trim(),
      steps: [],
      isFastCard: false,
    });
    setNoteTitle('');
    setNoteSummary('');
    setNoteContent('');
    setShowAdd(false);
    await load(query, category);
    setSelectedId(saved.id);
  }

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>Offline Knowledge Base</h1>
          <p className="page-subtitle">
            Instant full-text SQLite FTS5 search across field cards, hunting & preservation manuals, and your personal vault.
          </p>
        </div>
        <button className="btn-primary" onClick={() => setShowAdd(!showAdd)}>
          <Plus size={16} /> {showAdd ? 'Cancel' : 'Add personal note'}
        </button>
      </div>

      {showAdd && (
        <form className="panel stack" onSubmit={handleSaveNote}>
          <h2>Add note to local vault</h2>
          <div className="grid-2">
            <div>
              <label className="field-label">Title</label>
              <input
                className="input"
                required
                placeholder="e.g., Home Water Main Shutoff Location"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
              />
            </div>
            <div>
              <label className="field-label">Short summary</label>
              <input
                className="input"
                placeholder="Quick 1-line summary for search results"
                value={noteSummary}
                onChange={(e) => setNoteSummary(e.target.value)}
              />
            </div>
          </div>
          <div>
            <label className="field-label">Details & instructions</label>
            <textarea
              className="textarea"
              rows={4}
              placeholder="Write step-by-step instructions, generator oil specs, or local contact procedures..."
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
            />
          </div>
          <div>
            <button type="submit" className="btn-primary">
              Save to SQLite FTS5 vault
            </button>
          </div>
        </form>
      )}

      {/* Search & Category Filter */}
      <div className="panel">
        <div className="row" style={{ gap: '0.75rem' }}>
          <div style={{ position: 'relative', flex: 1, minWidth: 240 }}>
            <Search
              size={17}
              style={{
                position: 'absolute',
                left: 12,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            />
            <input
              className="input"
              style={{ paddingLeft: '2.35rem' }}
              placeholder="Search offline manuals (e.g., tourniquet, bleach, field dressing, BF-F8HP, latrine)..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <select
            className="select"
            style={{ width: 'auto', minWidth: 180 }}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {CATEGORIES.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid-command">
        {/* Reader Column */}
        <div className="stack">
          {selected ? (
            <article className="panel stack">
              <div>
                <h2>{selected.title}</h2>
                <p className="muted" style={{ margin: 0, maxWidth: '65ch' }}>
                  {selected.summary}
                </p>
              </div>

              {selected.steps.length > 0 && (
                <div>
                  <h3>Step-by-step protocol</h3>
                  <ol style={{ margin: '0.5rem 0 0', paddingLeft: '1.35rem' }} className="list-divider">
                    {selected.steps.map((s, idx) => (
                      <li key={idx} style={{ paddingTop: idx === 0 ? 0 : '0.65rem', marginTop: idx === 0 ? 0 : '0.65rem' }}>
                        {s}
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {selected.content && (
                <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '1rem' }}>
                  <h3>Field notes & context</h3>
                  <p style={{ maxWidth: '65ch', marginBottom: 0 }}>{selected.content}</p>
                </div>
              )}

              <div
                className="muted"
                style={{
                  borderTop: '1px solid var(--border-subtle)',
                  paddingTop: '0.75rem',
                  fontSize: '0.8125rem',
                }}
              >
                Source: {selected.sourceAttribution} · License: {selected.license}
              </div>
            </article>
          ) : (
            <div className="panel muted">No matching local guides found.</div>
          )}

          {/* Embedded Deterministic Community Sanitation Siting & Sizing Planner */}
          <div className="panel stack">
            <div className="row">
              <Users size={20} style={{ color: 'var(--accent)' }} />
              <h2 style={{ margin: 0 }}>Neighborhood sanitation siting &amp; sizing planner</h2>
            </div>

            <div className="grid-3">
              <div>
                <label className="field-label">Neighbors / users</label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  step={1}
                  className="input tabular"
                  value={commPeople}
                  onChange={(e) => setCommPeople(Math.max(1, Number(e.target.value) || 1))}
                />
              </div>
              <div>
                <label className="field-label">Expected outage (days)</label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  step={1}
                  className="input tabular"
                  value={commDays}
                  onChange={(e) => setCommDays(Math.max(1, Number(e.target.value) || 1))}
                />
              </div>
              <div>
                <label className="field-label">Ground / water table</label>
                <select
                  className="select"
                  value={highWaterTable ? 'high' : 'normal'}
                  onChange={(e) => setHighWaterTable(e.target.value === 'high')}
                >
                  <option value="normal">Drainable soil (&gt;5 ft above water table)</option>
                  <option value="high">High water table / flood zone / rocky urban lot</option>
                </select>
              </div>
            </div>

            {sanitationPlan && (
              <div
                style={{
                  borderTop: '1px solid var(--border-subtle)',
                  paddingTop: '0.85rem',
                }}
                className="stack"
              >
                <div>
                  <strong>Recommended setup:</strong> {sanitationPlan.systemLabel}
                </div>
                <div className="row-between tabular" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div>
                    <strong>{sanitationPlan.stallsNeeded}</strong> toilet stall(s) (max 20/stall) ·{' '}
                    <strong>{sanitationPlan.handwashingStations}</strong> handwashing station(s)
                  </div>
                  <div>
                    Daily output: <strong>{sanitationPlan.dailyUrineGallons} gal</strong> urine ·{' '}
                    <strong>{sanitationPlan.dailySolidsLbs} lb</strong> solids ·{' '}
                    <strong>{sanitationPlan.weeklyCoverGallons} gal/wk</strong> ash/lime/sawdust
                  </div>
                </div>
                {sanitationPlan.trenchDimensions && (
                  <div className="tabular">
                    <strong>Deep trench sizing:</strong> {sanitationPlan.trenchDimensions}
                  </div>
                )}
                <ul style={{ margin: 0, paddingLeft: '1.25rem' }} className="muted">
                  {sanitationPlan.sitingRules.map((rule, idx) => (
                    <li key={idx}>{rule}</li>
                  ))}
                </ul>
                <div className="muted">{sanitationPlan.warning}</div>
              </div>
            )}
          </div>

          {/* Embedded Deterministic Water Purification Calculator */}
          <div className="panel stack">
            <div className="row">
              <Droplets size={20} style={{ color: 'var(--accent)' }} />
              <h2 style={{ margin: 0 }}>Water purification dosing calculator</h2>
            </div>

            <div className="grid-4">
              <div>
                <label className="field-label">Volume (liters)</label>
                <input
                  type="number"
                  min={0.5}
                  step={0.5}
                  className="input tabular"
                  value={liters}
                  onChange={(e) => setLiters(Number(e.target.value) || 1)}
                />
              </div>
              <div>
                <label className="field-label">Unscented bleach %</label>
                <select
                  className="select tabular"
                  value={bleachPct}
                  onChange={(e) => setBleachPct(Number(e.target.value) as 5.25 | 6 | 8.25)}
                >
                  <option value={5.25}>5.25% NaOCl</option>
                  <option value={6}>6.0% NaOCl</option>
                  <option value={8.25}>8.25% NaOCl</option>
                </select>
              </div>
              <div>
                <label className="field-label">Water clarity</label>
                <select
                  className="select"
                  value={isCloudy ? 'cloudy' : 'clear'}
                  onChange={(e) => setIsCloudy(e.target.value === 'cloudy')}
                >
                  <option value="clear">Clear</option>
                  <option value="cloudy">Cloudy / cold</option>
                </select>
              </div>
              <div>
                <label className="field-label">Elevation (ft)</label>
                <input
                  type="number"
                  min={0}
                  step={500}
                  className="input tabular"
                  value={elevation}
                  onChange={(e) => setElevation(Number(e.target.value) || 0)}
                />
              </div>
            </div>

            {waterResult && (
              <div
                style={{
                  borderTop: '1px solid var(--border-subtle)',
                  paddingTop: '0.85rem',
                }}
              >
                <div className="row-between tabular">
                  <div>
                    <strong>{waterResult.bleachDrops} drops</strong> ({waterResult.bleachMl} mL) for{' '}
                    {waterResult.liters} L ({waterResult.gallons} gal) · Wait{' '}
                    <strong>{waterResult.waitMinutes} min</strong>
                  </div>
                  <div>
                    Or rolling boil: <strong>{waterResult.boilMinutes} min</strong>
                  </div>
                </div>
                <div className="muted" style={{ marginTop: '0.35rem' }}>
                  {waterResult.warning}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Index List */}
        <div className="panel">
          <h2>Local library ({articles.length})</h2>
          <div className="list-divider">
            {articles.map((a) => (
              <button
                key={a.id}
                onClick={() => setSelectedId(a.id)}
                style={{
                  display: 'block',
                  width: '100%',
                  textAlign: 'left',
                  background: a.id === selected?.id ? 'var(--bg-surface-elevated)' : 'transparent',
                  border: 'none',
                  borderRadius: 6,
                  padding: '0.65rem',
                  cursor: 'pointer',
                }}
              >
                <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{a.title}</div>
                <div className="muted" style={{ marginTop: '0.2rem' }}>
                  {a.summary}
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

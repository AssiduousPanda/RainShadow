import { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Droplets,
  Flame,
  HeartPulse,
  Plus,
  Radio,
  ShieldAlert,
  Sprout,
  Tent,
  Utensils,
} from 'lucide-react';
import type { DashboardPayload } from '../api';

interface CommandViewProps {
  data: DashboardPayload;
  fieldMode: boolean;
  onNavigate: (tab: string, articleId?: string) => void;
  onChangeTier: (tier: 'normal' | 'conservative' | 'survival') => Promise<void>;
  onAddManualTask: (title: string) => Promise<void>;
  onToggleManualTask: (id: string, title: string, completed: boolean) => Promise<void>;
}

export function CommandView({
  data,
  fieldMode,
  onNavigate,
  onChangeTier,
  onAddManualTask,
  onToggleManualTask,
}: CommandViewProps) {
  const [newTask, setNewTask] = useState('');
  const { runway, settings, proactiveTasks, manualTasks, beds, activity } = data;

  const readyBeds = beds.filter((b) => b.status === 'ready');
  const waterPct = Math.min(100, Math.round((runway.waterDays / 30) * 100));
  const foodPct = Math.min(100, Math.round((runway.foodDays / 90) * 100));

  async function handleAddTask(e: React.FormEvent) {
    e.preventDefault();
    if (!newTask.trim()) return;
    await onAddManualTask(newTask.trim());
    setNewTask('');
  }

  if (fieldMode) {
    return (
      <div className="stack">
        <div className="page-header">
          <div>
            <h1>Field Emergency Mode</h1>
            <p className="page-subtitle">
              Zero-latency protocols and tools formatted for touchscreen and low-light use.
            </p>
          </div>
          <div className="tabular muted">
            {runway.waterDays}d water · {runway.foodDays}d food · {settings.regionName}
          </div>
        </div>

        <div className="field-grid">
          <button
            className="field-tile"
            onClick={() => onNavigate('knowledge', 'fc-first-aid-march')}
          >
            <HeartPulse size={28} />
            <div>
              <h3>First Aid & Trauma (MARCH)</h3>
              <p className="muted" style={{ margin: 0 }}>
                Bleeding, tourniquet, airway, shock, hypothermia
              </p>
            </div>
          </button>

          <button
            className="field-tile"
            onClick={() => onNavigate('knowledge', 'fc-water-purify')}
          >
            <Droplets size={28} />
            <div>
              <h3>Water Purification & Dosing</h3>
              <p className="muted" style={{ margin: 0 }}>
                Bleach drop calculator, boiling, pre-filtration
              </p>
            </div>
          </button>

          <button
            className="field-tile"
            onClick={() => onNavigate('knowledge', 'fc-shelter-thermal')}
          >
            <Tent size={28} />
            <div>
              <h3>Shelter & Cold Protection</h3>
              <p className="muted" style={{ margin: 0 }}>
                Urban blackout micro-climate & wilderness shelter
              </p>
            </div>
          </button>

          <button
            className="field-tile"
            onClick={() => onNavigate('knowledge', 'fc-sanitation-wash')}
          >
            <ShieldAlert size={28} />
            <div>
              <h3>Sanitation & WASH</h3>
              <p className="muted" style={{ margin: 0 }}>
                Twin-bucket toilet, latrine siting, disinfection
              </p>
            </div>
          </button>

          <button
            className="field-tile"
            onClick={() => onNavigate('knowledge', 'fc-firecraft')}
          >
            <Flame size={28} />
            <div>
              <h3>Wet-Weather Firecraft</h3>
              <p className="muted" style={{ margin: 0 }}>
                PNW tinder, feather sticks, Dakota fire hole
              </p>
            </div>
          </button>

          <button
            className="field-tile"
            onClick={() => onNavigate('knowledge', 'fc-hunting-dressing')}
          >
            <Utensils size={28} />
            <div>
              <h3>Field Dressing & Preservation</h3>
              <p className="muted" style={{ margin: 0 }}>
                Small/big game processing, organ checks, canning
              </p>
            </div>
          </button>

          <button className="field-tile" onClick={() => onNavigate('radio')}>
            <Radio size={28} />
            <div>
              <h3>BF-F8HP & Mesh Comms</h3>
              <p className="muted" style={{ margin: 0 }}>
                Keypad guide, CHIRP validator, emergency channels
              </p>
            </div>
          </button>

          <button className="field-tile" onClick={() => onNavigate('playbooks')}>
            <BookOpen size={28} />
            <div>
              <h3>48-Hour Crisis Playbook</h3>
              <p className="muted" style={{ margin: 0 }}>
                Step-by-step stabilization checklist
              </p>
            </div>
          </button>

          <button
            className="field-tile field-tile-sos"
            onClick={() => onNavigate('radio')}
          >
            <div className="row">
              <AlertTriangle size={28} />
              <div>
                <strong style={{ fontSize: '1.15rem', display: 'block' }}>
                  Optical Morse SOS & Signal Transceiver
                </strong>
                <span style={{ fontSize: '0.875rem', opacity: 0.9 }}>
                  Blink custom Morse messages or decode incoming flashes with your camera
                </span>
              </div>
            </div>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>Command Center</h1>
          <p className="page-subtitle">
            Local readiness overview for {settings.regionName} (Zone {settings.hardinessZone} · Frost window {settings.lastFrostDate} to {settings.firstFrostDate}).
          </p>
        </div>

        <div className="segmented" role="group" aria-label="Rationing tier">
          {(['normal', 'conservative', 'survival'] as const).map((tier) => (
            <button
              key={tier}
              className={settings.rationingTier === tier ? 'active' : ''}
              onClick={() => onChangeTier(tier)}
            >
              {tier === 'normal'
                ? 'Normal (100%)'
                : tier === 'conservative'
                  ? 'Conservative (80%)'
                  : 'Survival (60%)'}
            </button>
          ))}
        </div>
      </div>

      {/* Top Readiness Strip */}
      <div className="grid-4">
        <div className="panel">
          <div className="muted">Water reserve runway</div>
          <div className="metric-value tabular" style={{ marginTop: '0.35rem' }}>
            {runway.waterDays} days
          </div>
          <div className="muted tabular" style={{ marginTop: '0.25rem' }}>
            {runway.totalWaterGallons} gal stocked · {runway.dailyWaterGallonsNeed} gal/day
          </div>
          <div className="progress-track">
            <div
              className={`progress-fill ${runway.waterDays < 7 ? 'danger' : runway.waterDays < 14 ? 'warn' : ''}`}
              style={{ width: `${waterPct}%` }}
            />
          </div>
        </div>

        <div className="panel">
          <div className="muted">Food calorie runway</div>
          <div className="metric-value tabular" style={{ marginTop: '0.35rem' }}>
            {runway.foodDays} days
          </div>
          <div className="muted tabular" style={{ marginTop: '0.25rem' }}>
            {runway.totalKcal.toLocaleString()} kcal · {runway.dailyKcalNeed.toLocaleString()} kcal/day
          </div>
          <div className="progress-track">
            <div
              className={`progress-fill ${runway.foodDays < 14 ? 'danger' : runway.foodDays < 30 ? 'warn' : ''}`}
              style={{ width: `${foodPct}%` }}
            />
          </div>
        </div>

        <div className="panel">
          <div className="muted">Garden harvest pulse</div>
          <div className="metric-value tabular" style={{ marginTop: '0.35rem' }}>
            {readyBeds.length} ready
          </div>
          <div className="muted" style={{ marginTop: '0.25rem' }}>
            {readyBeds.length > 0
              ? readyBeds.map((b) => b.cropName).join(', ')
              : `${beds.length} active bed(s) growing`}
          </div>
        </div>

        <div className="panel">
          <div className="muted">Radio & local vault</div>
          <div className="metric-value" style={{ marginTop: '0.35rem', fontSize: '1.35rem' }}>
            {settings.radioModel}
          </div>
          <div className="muted tabular" style={{ marginTop: '0.35rem' }}>
            {settings.gmrsCallsign ? `GMRS ${settings.gmrsCallsign} · ` : ''}
            {data.knowledgeCount} local guides indexed
          </div>
        </div>
      </div>

      {/* Nutritional / Supply Gaps Banner */}
      {runway.gaps.length > 0 && (
        <div
          className="panel"
          style={{
            borderColor: 'var(--status-warn)',
            background: 'var(--status-warn-soft)',
          }}
        >
          <div className="row" style={{ alignItems: 'flex-start' }}>
            <AlertTriangle size={20} style={{ color: 'var(--status-warn)', marginTop: 2, flexShrink: 0 }} />
            <div style={{ flex: 1 }}>
              <h3>Supply & rationing gaps detected</h3>
              <ul style={{ margin: '0.25rem 0 0', paddingLeft: '1.25rem' }}>
                {runway.gaps.map((g, i) => (
                  <li key={i} style={{ fontSize: 'var(--text-body)' }}>
                    {g}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Main Two-Column Command Grid */}
      <div className="grid-command">
        {/* Left: Proactive Readiness Tasks + Manual Plan */}
        <div className="panel stack">
          <div className="row-between">
            <div>
              <h2>Proactive readiness tasks</h2>
              <p className="muted" style={{ margin: 0 }}>
                Automatically surfaced from missing household medical data, expiring supplies, and garden care.
              </p>
            </div>
            <button className="btn-subtle" onClick={() => onNavigate('household')}>
              Manage roster
            </button>
          </div>

          <div className="list-divider">
            {proactiveTasks.length === 0 ? (
              <p className="status-text-ok">All tracked household profiles, supplies, and garden beds are up to date.</p>
            ) : (
              proactiveTasks.map((task) => (
                <div key={task.id} className="row-between">
                  <div>
                    <div style={{ fontWeight: 600 }}>{task.title}</div>
                    <div className="muted">{task.detail}</div>
                  </div>
                  <button
                    className="btn-subtle"
                    onClick={() =>
                      onNavigate(
                        task.source === 'medical'
                          ? 'household'
                          : task.source === 'garden'
                            ? 'garden'
                            : 'supplies'
                      )
                    }
                  >
                    Resolve
                  </button>
                </div>
              ))
            )}
          </div>

          <div style={{ borderTop: '1px solid var(--border-strong)', paddingTop: '1rem' }}>
            <h3>Personal prep checklist</h3>
            <form onSubmit={handleAddTask} className="row" style={{ marginTop: '0.5rem', marginBottom: '0.75rem' }}>
              <input
                className="input"
                style={{ flex: 1 }}
                placeholder="Add a readiness task (e.g., Buy FTDI K1 cable for BF-F8HP)"
                value={newTask}
                onChange={(e) => setNewTask(e.target.value)}
              />
              <button type="submit" className="btn-primary">
                <Plus size={16} /> Add
              </button>
            </form>

            <div className="list-divider">
              {manualTasks.map((t) => (
                <label key={t.id} className="task-item" style={{ cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    className="task-check"
                    checked={t.completed}
                    onChange={(e) => onToggleManualTask(t.id, t.title, e.target.checked)}
                  />
                  <span
                    style={{
                      textDecoration: t.completed ? 'line-through' : 'none',
                      color: t.completed ? 'var(--text-muted)' : 'var(--text-primary)',
                    }}
                  >
                    {t.title}
                  </span>
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Quick Fast Cards & Recent Activity */}
        <div className="stack">
          <div className="panel">
            <h2>Instant field cards</h2>
            <div className="grid-2" style={{ gap: '0.65rem', marginTop: '0.75rem' }}>
              {[
                { id: 'fc-first-aid-march', label: 'First Aid (MARCH)', icon: HeartPulse },
                { id: 'fc-water-purify', label: 'Water Purification', icon: Droplets },
                { id: 'fc-shelter-thermal', label: 'Shelter & Thermal', icon: Tent },
                { id: 'fc-sanitation-wash', label: 'Sanitation (WASH)', icon: ShieldAlert },
                { id: 'fc-hunting-dressing', label: 'Game Processing', icon: Utensils },
                { id: 'fc-baofeng-bf8hp', label: 'BF-F8HP Keypad', icon: Radio },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.id}
                    className="btn-subtle"
                    style={{ justifyContent: 'flex-start', padding: '0.7rem 0.85rem' }}
                    onClick={() => onNavigate('knowledge', card.id)}
                  >
                    <Icon size={17} />
                    <span>{card.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="panel">
            <div className="row-between" style={{ marginBottom: '0.75rem' }}>
              <h2 style={{ margin: 0 }}>Recent local activity</h2>
              <Sprout size={18} className="muted" />
            </div>
            <div className="list-divider">
              {activity.slice(0, 6).map((a) => (
                <div key={a.id}>
                  <div style={{ fontSize: 'var(--text-sm)' }}>{a.message}</div>
                  <div className="muted tabular" style={{ fontSize: '0.8125rem' }}>
                    {new Date(a.createdAt).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

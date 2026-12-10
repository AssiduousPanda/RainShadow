import { useState } from 'react';
import type { PlaybookStep } from '../api';

interface PlaybooksViewProps {
  playbooks: PlaybookStep[];
  onToggle: (id: string, completed: boolean) => Promise<void>;
}

const HORIZONS: { key: '48h' | '1m' | '6m'; label: string; subtitle: string }[] = [
  {
    key: '48h',
    label: 'First 48–72 Hours',
    subtitle: 'Stabilize utilities, capture clean water, tune emergency comms, and sequence perishables.',
  },
  {
    key: '1m',
    label: 'First Month (Days 3–30)',
    subtitle: 'Shift to structured rationing, daily water/sanitation routines, fuel-saving cooking, and fast greens.',
  },
  {
    key: '6m',
    label: 'First 6 Months+',
    subtitle: 'Transition to calorie gardening, rainwater catchment, food preservation, and equipment maintenance.',
  },
];

export function PlaybooksView({ playbooks, onToggle }: PlaybooksViewProps) {
  const [horizon, setHorizon] = useState<'48h' | '1m' | '6m'>('48h');
  const active = playbooks.filter((p) => p.horizon === horizon);
  const doneCount = active.filter((p) => p.completed).length;
  const pct = active.length > 0 ? Math.round((doneCount / active.length) * 100) : 0;
  const meta = HORIZONS.find((h) => h.key === horizon)!;

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>Time-Horizon Crisis Playbooks</h1>
          <p className="page-subtitle">{meta.subtitle}</p>
        </div>

        <div className="segmented" role="tablist">
          {HORIZONS.map((h) => (
            <button
              key={h.key}
              className={horizon === h.key ? 'active' : ''}
              onClick={() => setHorizon(h.key)}
            >
              {h.label}
            </button>
          ))}
        </div>
      </div>

      <div className="panel">
        <div className="row-between">
          <div>
            <h2>{meta.label}</h2>
            <div className="muted tabular">
              {doneCount} of {active.length} milestones completed ({pct}%)
            </div>
          </div>
        </div>
        <div className="progress-track" style={{ marginBottom: '1.25rem' }}>
          <div className="progress-fill" style={{ width: `${pct}%` }} />
        </div>

        <div className="list-divider">
          {active.map((step) => (
            <label key={step.id} className="task-item" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                className="task-check"
                checked={step.completed}
                onChange={(e) => onToggle(step.id, e.target.checked)}
              />
              <div style={{ flex: 1 }}>
                <div className="row-between">
                  <strong
                    style={{
                      textDecoration: step.completed ? 'line-through' : 'none',
                      color: step.completed ? 'var(--text-muted)' : 'var(--text-primary)',
                    }}
                  >
                    {step.title}
                  </strong>
                  <span className="muted">{step.category}</span>
                </div>
                <p className="muted" style={{ margin: '0.25rem 0 0', maxWidth: '68ch' }}>
                  {step.detail}
                </p>
              </div>
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}

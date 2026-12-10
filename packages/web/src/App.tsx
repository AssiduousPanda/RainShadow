import { useEffect, useState } from 'react';
import {
  BookOpen,
  ClipboardList,
  Compass,
  Eye,
  LayoutDashboard,
  Mountain,
  Package,
  Radio,
  Sprout,
  Users,
} from 'lucide-react';
import { api, type DashboardPayload } from './api';
import { CommandView } from './views/CommandView';
import { GardenView } from './views/GardenView';
import { HouseholdView } from './views/HouseholdView';
import { KnowledgeView } from './views/KnowledgeView';
import { PlaybooksView } from './views/PlaybooksView';
import { RadioMorseView } from './views/RadioMorseView';
import { SuppliesKitchenView } from './views/SuppliesKitchenView';

type TabKey = 'command' | 'playbooks' | 'knowledge' | 'supplies' | 'garden' | 'radio' | 'household';

const NAV_ITEMS: { key: TabKey; label: string; icon: typeof LayoutDashboard }[] = [
  { key: 'command', label: 'Command', icon: LayoutDashboard },
  { key: 'playbooks', label: 'Playbooks', icon: ClipboardList },
  { key: 'knowledge', label: 'Knowledge', icon: BookOpen },
  { key: 'supplies', label: 'Supplies & Kitchen', icon: Package },
  { key: 'garden', label: 'Garden', icon: Sprout },
  { key: 'radio', label: 'Radio & Morse', icon: Radio },
  { key: 'household', label: 'Household', icon: Users },
];

export function App() {
  const [tab, setTab] = useState<TabKey>('command');
  const [initialArticleId, setInitialArticleId] = useState<string | undefined>(undefined);
  const [fieldMode, setFieldMode] = useState(false);
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [error, setError] = useState('');

  async function refresh() {
    try {
      const payload = await api.getDashboard();
      setData(payload);
      document.documentElement.dataset.theme = payload.settings.redNightMode ? 'red-night' : '';
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect to local RainShadow server.');
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  function handleNavigate(nextTab: string, articleId?: string) {
    setFieldMode(false);
    setInitialArticleId(articleId);
    setTab(nextTab as TabKey);
  }

  async function toggleRedNight() {
    if (!data) return;
    const next = !data.settings.redNightMode;
    document.documentElement.dataset.theme = next ? 'red-night' : '';
    await api.updateSettings({ redNightMode: next });
    await refresh();
  }

  if (error) {
    return (
      <div className="workspace">
        <div className="panel">
          <h1>RainShadow local server offline</h1>
          <p className="muted">{error}</p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="workspace">
        <div className="muted">Loading RainShadow local vault...</div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <Mountain size={16} />
          </span>
          <span>RainShadow</span>
        </div>

        <nav className="nav-links" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                className={`nav-btn ${!fieldMode && tab === item.key ? 'active' : ''}`}
                onClick={() => {
                  setFieldMode(false);
                  setTab(item.key);
                }}
              >
                <Icon size={16} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="topbar-controls">
          <button
            className={`mode-toggle ${fieldMode ? 'active' : ''}`}
            aria-pressed={fieldMode}
            onClick={() => setFieldMode((v) => !v)}
            title="High-contrast touch emergency layout"
          >
            <Compass size={15} />
            <span>Field mode</span>
          </button>
          <button
            className={`mode-toggle ${data.settings.redNightMode ? 'active' : ''}`}
            aria-pressed={data.settings.redNightMode}
            onClick={toggleRedNight}
            title="Preserve night vision"
          >
            <Eye size={15} />
            <span>Red night</span>
          </button>
        </div>
      </header>

      <main className="workspace">
        {(fieldMode || tab === 'command') && (
          <CommandView
            data={data}
            fieldMode={fieldMode}
            onNavigate={handleNavigate}
            onChangeTier={async (tier) => {
              await api.updateSettings({ rationingTier: tier });
              await refresh();
            }}
            onAddManualTask={async (title) => {
              await api.saveTask({ title });
              await refresh();
            }}
            onToggleManualTask={async (id, title, completed) => {
              await api.saveTask({ id, title, completed });
              await refresh();
            }}
          />
        )}

        {!fieldMode && tab === 'playbooks' && (
          <PlaybooksView
            playbooks={data.playbooks}
            onToggle={async (id, completed) => {
              await api.togglePlaybook(id, completed);
              await refresh();
            }}
          />
        )}

        {!fieldMode && tab === 'knowledge' && <KnowledgeView initialArticleId={initialArticleId} />}

        {!fieldMode && tab === 'supplies' && (
          <SuppliesKitchenView runway={data.runway} onChanged={refresh} />
        )}

        {!fieldMode && tab === 'garden' && (
          <GardenView settings={data.settings} onChanged={refresh} />
        )}

        {!fieldMode && tab === 'radio' && <RadioMorseView />}

        {!fieldMode && tab === 'household' && (
          <HouseholdView settings={data.settings} dbPath={data.dbPath} onChanged={refresh} />
        )}
      </main>
    </div>
  );
}

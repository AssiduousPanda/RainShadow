import { useEffect, useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import { api, type DashboardPayload, type HouseholdMember } from '../api';

interface HouseholdViewProps {
  settings: DashboardPayload['settings'];
  dbPath: string;
  onChanged: () => Promise<void>;
}

export function HouseholdView({ settings, dbPath, onChanged }: HouseholdViewProps) {
  const [members, setMembers] = useState<HouseholdMember[]>([]);
  const [editing, setEditing] = useState<Partial<HouseholdMember> | null>(null);
  const [localSettings, setLocalSettings] = useState(settings);
  const [savedMsg, setSavedMsg] = useState('');

  async function load() {
    setMembers(await api.listMembers());
  }

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    setLocalSettings(settings);
  }, [settings]);

  async function handleSaveMember(e: React.FormEvent) {
    e.preventDefault();
    if (!editing?.name?.trim()) return;
    await api.saveMember(editing);
    setEditing(null);
    await load();
    await onChanged();
  }

  async function handleDeleteMember(id: string) {
    await api.deleteMember(id);
    await load();
    await onChanged();
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    await api.updateSettings(localSettings);
    await onChanged();
    setSavedMsg('Saved locally');
    setTimeout(() => setSavedMsg(''), 2000);
  }

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>Household Medical Roster & Settings</h1>
          <p className="page-subtitle">
            Stored strictly on your local PC. Any missing critical medical fields automatically generate readiness tasks on the Command Center.
          </p>
        </div>
        <button
          className="btn-primary"
          onClick={() =>
            setEditing({
              name: '',
              role: 'adult',
              dailyKcalTarget: 2000,
              dailyWaterGallons: 1.5,
              activityLevel: 'moderate',
              bloodType: '',
              allergies: '',
              medications: '',
              chronicConditions: '',
              tetanusDate: '',
              emergencyContact: '',
              notes: '',
            })
          }
        >
          <Plus size={16} /> Add household member
        </button>
      </div>

      {editing && (
        <form className="panel stack" onSubmit={handleSaveMember}>
          <h2>{editing.id ? `Edit ${editing.name}` : 'Add household member'}</h2>
          <div className="grid-4">
            <div>
              <label className="field-label">Name</label>
              <input className="input" required value={editing.name ?? ''} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
            </div>
            <div>
              <label className="field-label">Role</label>
              <select className="select" value={editing.role ?? 'adult'} onChange={(e) => setEditing({ ...editing, role: e.target.value as HouseholdMember['role'] })}>
                <option value="adult">Adult</option>
                <option value="child">Child</option>
                <option value="elder">Elder</option>
                <option value="pet">Pet</option>
              </select>
            </div>
            <div>
              <label className="field-label">Daily calories (kcal)</label>
              <input type="number" className="input tabular" value={editing.dailyKcalTarget ?? 2000} onChange={(e) => setEditing({ ...editing, dailyKcalTarget: Number(e.target.value) })} />
            </div>
            <div>
              <label className="field-label">Daily water (gal)</label>
              <input type="number" step="0.25" className="input tabular" value={editing.dailyWaterGallons ?? 1.5} onChange={(e) => setEditing({ ...editing, dailyWaterGallons: Number(e.target.value) })} />
            </div>
          </div>

          <div className="grid-3">
            <div>
              <label className="field-label">Blood type</label>
              <input className="input" placeholder="e.g., O+, A-, Unknown" value={editing.bloodType ?? ''} onChange={(e) => setEditing({ ...editing, bloodType: e.target.value })} />
            </div>
            <div>
              <label className="field-label">Allergies</label>
              <input className="input" placeholder="e.g., None, Penicillin, Peanuts" value={editing.allergies ?? ''} onChange={(e) => setEditing({ ...editing, allergies: e.target.value })} />
            </div>
            <div>
              <label className="field-label">Tetanus booster date</label>
              <input className="input tabular" placeholder="YYYY-MM" value={editing.tetanusDate ?? ''} onChange={(e) => setEditing({ ...editing, tetanusDate: e.target.value })} />
            </div>
          </div>

          <div className="grid-2">
            <div>
              <label className="field-label">Medications & dosages</label>
              <input className="input" placeholder="List prescriptions or 'None'" value={editing.medications ?? ''} onChange={(e) => setEditing({ ...editing, medications: e.target.value })} />
            </div>
            <div>
              <label className="field-label">Emergency / out-of-state contact</label>
              <input className="input" placeholder="Name & phone" value={editing.emergencyContact ?? ''} onChange={(e) => setEditing({ ...editing, emergencyContact: e.target.value })} />
            </div>
          </div>

          <div className="row">
            <button type="submit" className="btn-primary">
              <Save size={15} /> Save profile
            </button>
            <button type="button" className="btn-subtle" onClick={() => setEditing(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="grid-2">
        {members.map((m) => (
          <div key={m.id} className="panel stack" style={{ gap: '0.65rem' }}>
            <div className="row-between">
              <div>
                <h2 style={{ margin: 0 }}>{m.name}</h2>
                <div className="muted tabular">
                  {m.role} · {m.dailyKcalTarget} kcal/day · {m.dailyWaterGallons} gal water/day
                </div>
              </div>
              <div className="row">
                <button className="btn-subtle" onClick={() => setEditing(m)}>
                  Edit
                </button>
                <button className="btn-subtle" onClick={() => handleDeleteMember(m.id)} aria-label="Delete member">
                  <Trash2 size={14} />
                </button>
              </div>
            </div>

            <div className="grid-2" style={{ gap: '0.4rem' }}>
              <div className="muted"><strong>Blood type:</strong> {m.bloodType || <span className="status-text-warn">Missing</span>}</div>
              <div className="muted"><strong>Tetanus:</strong> {m.tetanusDate || <span className="status-text-warn">Missing</span>}</div>
              <div className="muted"><strong>Allergies:</strong> {m.allergies || <span className="status-text-danger">Missing</span>}</div>
              <div className="muted"><strong>Medications:</strong> {m.medications || <span className="status-text-danger">Missing</span>}</div>
            </div>
            <div className="muted">
              <strong>Emergency contact:</strong> {m.emergencyContact || <span className="status-text-warn">Missing</span>}
            </div>
          </div>
        ))}
      </div>

      {/* Regional, Radio & Air-Gap Settings */}
      <form className="panel stack" onSubmit={handleSaveSettings}>
        <div className="row-between">
          <h2 style={{ margin: 0 }}>Station, region & air-gap settings</h2>
          {savedMsg && <span className="status-text-ok">{savedMsg}</span>}
        </div>
        <div className="grid-3">
          <div>
            <label className="field-label">Region name</label>
            <input className="input" value={localSettings.regionName} onChange={(e) => setLocalSettings({ ...localSettings, regionName: e.target.value })} />
          </div>
          <div>
            <label className="field-label">USDA hardiness zone</label>
            <input className="input" value={localSettings.hardinessZone} onChange={(e) => setLocalSettings({ ...localSettings, hardinessZone: e.target.value })} />
          </div>
          <div>
            <label className="field-label">Primary handheld radio</label>
            <input className="input" value={localSettings.radioModel} onChange={(e) => setLocalSettings({ ...localSettings, radioModel: e.target.value })} />
          </div>
          <div>
            <label className="field-label">GMRS / Amateur call sign (local only)</label>
            <input className="input" placeholder="e.g., WRVC559" value={localSettings.gmrsCallsign} onChange={(e) => setLocalSettings({ ...localSettings, gmrsCallsign: e.target.value })} />
          </div>
          <div>
            <label className="field-label">License expiration</label>
            <input type="date" className="input tabular" value={localSettings.gmrsExpiration} onChange={(e) => setLocalSettings({ ...localSettings, gmrsExpiration: e.target.value })} />
          </div>
          <label className="task-item" style={{ alignItems: 'center', marginTop: '1.4rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              className="task-check"
              checked={localSettings.airGapMode}
              onChange={(e) => setLocalSettings({ ...localSettings, airGapMode: e.target.checked })}
            />
            <span>Air-Gap Mode (disable update checks)</span>
          </label>
        </div>

        <div className="row-between">
          <button type="submit" className="btn-primary">
            <Save size={15} /> Save settings
          </button>
          <span className="muted" style={{ fontSize: '0.8125rem' }}>
            Local SQLite DB: {dbPath}
          </span>
        </div>
      </form>

      <div className="panel">
        <h2>About RainShadow & open-source credits</h2>
        <p className="muted" style={{ maxWidth: '72ch', marginBottom: 0 }}>
          RainShadow is licensed under the MIT License. Bundled guides draw from Public Domain U.S. government references (US Army FM 21-76 / TC 4-02.1, CDC/EPA, FEMA/Ready.gov, USDA) and CC0 OpenPlantDB. External Creative Commons archives such as iFixit (CC BY-NC-SA 3.0) and Kiwix Wikipedia packs are downloaded directly by the user to local storage.
        </p>
      </div>
    </div>
  );
}

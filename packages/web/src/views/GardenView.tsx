import { useEffect, useState } from 'react';
import { Check, Droplets, Leaf, Plus, Sprout } from 'lucide-react';
import { api, type DashboardPayload, type GardenBed } from '../api';

interface GardenViewProps {
  settings: DashboardPayload['settings'];
  onChanged: () => Promise<void>;
}

export function GardenView({ settings, onChanged }: GardenViewProps) {
  const [beds, setBeds] = useState<GardenBed[]>([]);
  const [showAdd, setShowAdd] = useState(false);

  const [name, setName] = useState('');
  const [cropName, setCropName] = useState('');
  const [plantFamily, setPlantFamily] = useState('Brassicaceae');
  const [bedType, setBedType] = useState<GardenBed['bedType']>('raised');
  const [daysToMaturity, setDaysToMaturity] = useState(60);
  const [wateringIntervalDays, setWateringIntervalDays] = useState(3);
  const [feedingIntervalDays, setFeedingIntervalDays] = useState(21);
  const [feedingNotes, setFeedingNotes] = useState('Compost top-dress or fish emulsion');
  const [companionCrops, setCompanionCrops] = useState('');

  async function load() {
    setBeds(await api.listGarden());
  }

  useEffect(() => {
    load();
  }, []);

  async function handleAction(id: string, action: 'water' | 'feed' | 'harvest') {
    await api.gardenAction(id, action);
    await load();
    await onChanged();
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !cropName.trim()) return;
    await api.saveGarden({
      name: name.trim(),
      cropName: cropName.trim(),
      plantFamily,
      bedType,
      daysToMaturity,
      wateringIntervalDays,
      feedingIntervalDays,
      feedingNotes,
      companionCrops,
      status: 'growing',
    });
    setName('');
    setCropName('');
    setShowAdd(false);
    await load();
    await onChanged();
  }

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>Garden & Calorie Crop Manager</h1>
          <p className="page-subtitle">
            {settings.regionName} · USDA Zone {settings.hardinessZone} · Frost-free window {settings.lastFrostDate} to {settings.firstFrostDate}
          </p>
        </div>
        <button className="btn-primary" onClick={() => setShowAdd(!showAdd)}>
          <Plus size={16} /> {showAdd ? 'Cancel' : 'Add planting bed'}
        </button>
      </div>

      {showAdd && (
        <form className="panel stack" onSubmit={handleAdd}>
          <h2>Add new bed or planting</h2>
          <div className="grid-4">
            <div>
              <label className="field-label">Bed / plot name</label>
              <input className="input" required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g., Raised Bed 4" />
            </div>
            <div>
              <label className="field-label">Crop</label>
              <input className="input" required value={cropName} onChange={(e) => setCropName(e.target.value)} placeholder="e.g., Butternut Squash" />
            </div>
            <div>
              <label className="field-label">Plant family (rotation)</label>
              <select className="select" value={plantFamily} onChange={(e) => setPlantFamily(e.target.value)}>
                <option value="Brassicaceae">Brassicaceae (Kale, Cabbage, Broccoli)</option>
                <option value="Solanaceae">Solanaceae (Potatoes, Tomatoes)</option>
                <option value="Fabaceae">Fabaceae (Beans, Peas — Nitrogen fixers)</option>
                <option value="Cucurbitaceae">Cucurbitaceae (Winter Squash, Zucchini)</option>
                <option value="Amaranthaceae">Amaranthaceae (Spinach, Beets, Chard)</option>
                <option value="Amaryllidaceae">Amaryllidaceae (Garlic, Onions)</option>
              </select>
            </div>
            <div>
              <label className="field-label">Bed type</label>
              <select className="select" value={bedType} onChange={(e) => setBedType(e.target.value as GardenBed['bedType'])}>
                <option value="raised">Raised bed</option>
                <option value="cold_frame">Cold frame</option>
                <option value="in_ground">In-ground plot</option>
                <option value="container">Container</option>
              </select>
            </div>
          </div>

          <div className="grid-4">
            <div>
              <label className="field-label">Days to maturity</label>
              <input type="number" className="input tabular" value={daysToMaturity} onChange={(e) => setDaysToMaturity(Number(e.target.value))} />
            </div>
            <div>
              <label className="field-label">Water every (days)</label>
              <input type="number" className="input tabular" value={wateringIntervalDays} onChange={(e) => setWateringIntervalDays(Number(e.target.value))} />
            </div>
            <div>
              <label className="field-label">Feed every (days)</label>
              <input type="number" className="input tabular" value={feedingIntervalDays} onChange={(e) => setFeedingIntervalDays(Number(e.target.value))} />
            </div>
            <div>
              <label className="field-label">Companions</label>
              <input className="input" value={companionCrops} onChange={(e) => setCompanionCrops(e.target.value)} placeholder="e.g., Bush Beans, Marigolds" />
            </div>
          </div>

          <div>
            <label className="field-label">Feeding / soil fertility notes</label>
            <input className="input" value={feedingNotes} onChange={(e) => setFeedingNotes(e.target.value)} />
          </div>

          <div>
            <button type="submit" className="btn-primary">Save bed</button>
          </div>
        </form>
      )}

      <div className="grid-2">
        {beds.map((bed) => (
          <div key={bed.id} className="panel stack" style={{ gap: '0.85rem' }}>
            <div className="row-between">
              <div>
                <h2 style={{ margin: 0 }}>{bed.cropName}</h2>
                <div className="muted">
                  {bed.name} ({bed.bedType.replace('_', ' ')}) · {bed.plantFamily}
                </div>
              </div>
              <div className={bed.status === 'ready' ? 'status-text-ok' : 'muted'}>
                {bed.status === 'ready'
                  ? 'Ready to harvest'
                  : bed.status === 'harvested'
                    ? 'Harvested'
                    : 'Growing'}
              </div>
            </div>

            <div className="grid-2" style={{ gap: '0.6rem' }}>
              <div className="muted tabular">
                <strong>Planted:</strong> {bed.plantedAt} ({bed.daysToMaturity}d maturity)
              </div>
              <div className="muted tabular">
                <strong>Last watered:</strong> {bed.lastWateredAt} (every {bed.wateringIntervalDays}d)
              </div>
              <div className="muted tabular">
                <strong>Last fed:</strong> {bed.lastFedAt} (every {bed.feedingIntervalDays}d)
              </div>
              <div className="muted">
                <strong>Feeding:</strong> {bed.feedingNotes}
              </div>
            </div>

            {bed.companionCrops && (
              <div className="muted">
                <strong>Companions:</strong> {bed.companionCrops}
              </div>
            )}
            {bed.notes && <div className="muted">{bed.notes}</div>}

            <div className="row" style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '0.75rem' }}>
              <button className="btn-subtle" onClick={() => handleAction(bed.id, 'water')}>
                <Droplets size={15} /> Watered today
              </button>
              <button className="btn-subtle" onClick={() => handleAction(bed.id, 'feed')}>
                <Leaf size={15} /> Fed today
              </button>
              {bed.status !== 'harvested' && (
                <button className="btn-subtle" onClick={() => handleAction(bed.id, 'harvest')}>
                  <Check size={15} /> Mark harvested
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="panel">
        <div className="row" style={{ marginBottom: '0.5rem' }}>
          <Sprout size={18} style={{ color: 'var(--status-ok)' }} />
          <h2 style={{ margin: 0 }}>Seattle / PNW Zone 8b rotation & survival tips</h2>
        </div>
        <p className="muted" style={{ maxWidth: '75ch', marginBottom: 0 }}>
          Rotate plant families on a 3–4 year cycle (Legumes → Brassicas → Roots/Alliums → Solanaceae/Squash) to prevent blight and rebuild nitrogen naturally. Overwinter garlic, hardy kale, and cold-frame spinach for year-round greens during wet Puget Sound winters.
        </p>
      </div>
    </div>
  );
}

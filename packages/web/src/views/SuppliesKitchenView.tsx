import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api, type DashboardPayload, type RecipeMatch, type SupplyItem } from '../api';

interface SuppliesKitchenViewProps {
  runway: DashboardPayload['runway'];
  onChanged: () => Promise<void>;
}

const SUBSTITUTIONS = [
  { missing: '1 Egg (baking)', swap: '1 tbsp ground flax/chia + 3 tbsp water (rest 5 min), OR 3 tbsp aquafaba (bean liquid), OR 1/4 cup applesauce.' },
  { missing: '1 Cup Milk', swap: '1/3 cup dry powdered milk + 1 cup water (+ 1 tsp oil for richness).' },
  { missing: '1 tsp Baking Powder', swap: '1/4 tsp baking soda + 1/2 tsp cream of tartar (or 1 tsp vinegar/lemon juice in liquid).' },
  { missing: '1 Cup Butter', swap: '7/8 cup olive/vegetable oil or rendered lard/tallow.' },
  { missing: 'Commercial Yeast', swap: 'Use quick flatbreads (bannock/tortillas) or maintain a 1:1 flour + water wild sourdough starter.' },
];

export function SuppliesKitchenView({ runway, onChanged }: SuppliesKitchenViewProps) {
  const [subTab, setSubTab] = useState<'pantry' | 'cooking'>('pantry');
  const [supplies, setSupplies] = useState<SupplyItem[]>([]);
  const [recipes, setRecipes] = useState<RecipeMatch[]>([]);
  const [showAdd, setShowAdd] = useState(false);

  const [name, setName] = useState('');
  const [category, setCategory] = useState('grain_legume');
  const [location, setLocation] = useState('Home Pantry');
  const [quantity, setQuantity] = useState(1);
  const [unit, setUnit] = useState('lb');
  const [kcalPerUnit, setKcalPerUnit] = useState(1600);
  const [waterGallonsPerUnit, setWaterGallonsPerUnit] = useState(0);
  const [expiresAt, setExpiresAt] = useState('');

  async function load() {
    const [s, r] = await Promise.all([api.listSupplies(), api.listRecipes()]);
    setSupplies(s);
    setRecipes(r);
  }

  useEffect(() => {
    load();
  }, []);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    await api.saveSupply({
      name: name.trim(),
      category,
      location,
      quantity,
      unit,
      kcalPerUnit: category === 'water' ? 0 : kcalPerUnit,
      waterGallonsPerUnit: category === 'water' ? waterGallonsPerUnit || 1 : 0,
      expiresAt: expiresAt || null,
    });
    setName('');
    setShowAdd(false);
    await load();
    await onChanged();
  }

  async function adjustQty(item: SupplyItem, delta: number) {
    const nextQty = Math.max(0, Number((item.quantity + delta).toFixed(2)));
    await api.saveSupply({ ...item, quantity: nextQty });
    await load();
    await onChanged();
  }

  async function removeItem(id: string) {
    await api.deleteSupply(id);
    await load();
    await onChanged();
  }

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>Supplies, Rationing & Staple Cooking</h1>
          <p className="page-subtitle tabular">
            {runway.waterDays}d water · {runway.foodDays}d food ({runway.totalKcal.toLocaleString()} kcal) · Protein {runway.proteinDays}d · Fat {runway.fatDays}d
          </p>
        </div>

        <div className="row">
          <div className="segmented">
            <button className={subTab === 'pantry' ? 'active' : ''} onClick={() => setSubTab('pantry')}>
              Pantry inventory ({supplies.length})
            </button>
            <button className={subTab === 'cooking' ? 'active' : ''} onClick={() => setSubTab('cooking')}>
              Staple cooking ({recipes.length})
            </button>
          </div>
          {subTab === 'pantry' && (
            <button className="btn-primary" onClick={() => setShowAdd(!showAdd)}>
              <Plus size={16} /> {showAdd ? 'Cancel' : 'Add item'}
            </button>
          )}
        </div>
      </div>

      {subTab === 'pantry' && (
        <div className="stack">
          {showAdd && (
            <form className="panel stack" onSubmit={handleAdd}>
              <h2>Add supply item</h2>
              <div className="grid-4">
                <div>
                  <label className="field-label">Item name</label>
                  <input className="input" required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g., Pinto Beans" />
                </div>
                <div>
                  <label className="field-label">Category</label>
                  <select className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
                    <option value="water">Water</option>
                    <option value="grain_legume">Grains & legumes</option>
                    <option value="protein">Protein / canned meat</option>
                    <option value="fat_oil">Fats & oils</option>
                    <option value="produce_canned">Canned produce</option>
                    <option value="dairy_baking">Baking & dry dairy</option>
                    <option value="medical">Medical</option>
                    <option value="fuel_power">Fuel & power</option>
                  </select>
                </div>
                <div>
                  <label className="field-label">Storage location</label>
                  <input className="input" value={location} onChange={(e) => setLocation(e.target.value)} />
                </div>
                <div>
                  <label className="field-label">Expiration date</label>
                  <input type="date" className="input tabular" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
                </div>
              </div>
              <div className="grid-4">
                <div>
                  <label className="field-label">Quantity</label>
                  <input type="number" step="0.5" min={0} className="input tabular" value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} />
                </div>
                <div>
                  <label className="field-label">Unit</label>
                  <input className="input" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="lb / cans / jugs" />
                </div>
                {category === 'water' ? (
                  <div>
                    <label className="field-label">Gallons per unit</label>
                    <input type="number" step="0.5" min={0} className="input tabular" value={waterGallonsPerUnit} onChange={(e) => setWaterGallonsPerUnit(Number(e.target.value))} />
                  </div>
                ) : (
                  <div>
                    <label className="field-label">Calories (kcal) per unit</label>
                    <input type="number" step="50" min={0} className="input tabular" value={kcalPerUnit} onChange={(e) => setKcalPerUnit(Number(e.target.value))} />
                  </div>
                )}
              </div>
              <div>
                <button type="submit" className="btn-primary">Save supply item</button>
              </div>
            </form>
          )}

          <div className="panel" style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Location</th>
                  <th>Quantity</th>
                  <th>Reserve value</th>
                  <th>Expires (FEFO)</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {supplies.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <strong>{s.name}</strong>
                      {s.notes && <div className="muted">{s.notes}</div>}
                    </td>
                    <td className="muted">{s.location}</td>
                    <td className="tabular">
                      <strong>{s.quantity}</strong> {s.unit}
                    </td>
                    <td className="tabular muted">
                      {s.waterGallonsPerUnit > 0
                        ? `${(s.quantity * s.waterGallonsPerUnit).toFixed(1)} gal`
                        : `${Math.round(s.quantity * s.kcalPerUnit).toLocaleString()} kcal`}
                    </td>
                    <td className="tabular muted">{s.expiresAt || '—'}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button className="btn-subtle" style={{ padding: '0.25rem 0.55rem', marginRight: 4 }} onClick={() => adjustQty(s, -1)}>
                        -1
                      </button>
                      <button className="btn-subtle" style={{ padding: '0.25rem 0.55rem', marginRight: 8 }} onClick={() => adjustQty(s, 1)}>
                        +1
                      </button>
                      <button className="btn-subtle" style={{ padding: '0.25rem 0.5rem' }} onClick={() => removeItem(s.id)} aria-label="Delete item">
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'cooking' && (
        <div className="stack">
          <div className="grid-2">
            {recipes.map((r) => (
              <div key={r.id} className="panel stack" style={{ gap: '0.75rem' }}>
                <div className="row-between">
                  <div>
                    <h2 style={{ margin: 0 }}>{r.title}</h2>
                    <div className="muted tabular">
                      {r.prepMinutes} min · {r.servings} servings · {r.kcalPerServing} kcal/serving ·{' '}
                      {r.fuelMethod.replace(/_/g, ' ')}
                    </div>
                  </div>
                  <div className={r.matchPercent >= 80 ? 'status-text-ok tabular' : 'status-text-warn tabular'}>
                    {r.matchPercent}% in stock
                  </div>
                </div>

                <div>
                  <h3>Ingredients</h3>
                  <div className="muted">
                    <strong>Matched:</strong> {r.matchedIngredients.join(', ') || 'None'}
                    {r.missingIngredients.length > 0 && (
                      <span> · <strong>Missing:</strong> {r.missingIngredients.join(', ')}</span>
                    )}
                  </div>
                  {r.usesGardenHarvest && (
                    <div className="status-text-ok" style={{ fontSize: 'var(--text-sm)', marginTop: '0.2rem' }}>
                      Uses ready-to-harvest garden crop
                    </div>
                  )}
                </div>

                <div>
                  <h3>Steps</h3>
                  <ol style={{ margin: '0.25rem 0 0', paddingLeft: '1.25rem' }}>
                    {r.steps.map((st, idx) => (
                      <li key={idx} style={{ fontSize: 'var(--text-sm)', marginBottom: '0.3rem' }}>
                        {st}
                      </li>
                    ))}
                  </ol>
                </div>

                {r.substitutions.length > 0 && (
                  <div className="muted" style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '0.6rem' }}>
                    <strong>Swaps:</strong> {r.substitutions.join(' ')}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="panel">
            <h2>Emergency ingredient substitution matrix</h2>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Missing ingredient</th>
                  <th>Pantry substitute</th>
                </tr>
              </thead>
              <tbody>
                {SUBSTITUTIONS.map((s) => (
                  <tr key={s.missing}>
                    <td><strong>{s.missing}</strong></td>
                    <td className="muted">{s.swap}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

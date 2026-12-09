import React, { useEffect, useMemo, useState } from 'react';
import type { Location, Product, ProductGroup, QuantityUnit } from '@home-stock/shared';
import { PackagePlus, Plus, Search, X } from 'lucide-react';
import { api } from '../lib/api';

interface Props {
  open: boolean;
  onClose: () => void;
  products: Product[];
  locations: Location[];
  units: QuantityUnit[];
  groups: ProductGroup[];
  onSaved: (msg: string) => void;
}

const HINGLISH_HINTS: Record<string, string[]> = {
  chini: ['sugar', 'cheeni'],
  cheeni: ['sugar', 'cheeni'],
  doodh: ['milk', 'doodh'],
  dhaniya: ['dhaniya', 'coriander'],
  mirch: ['mirch', 'chilli'],
  mirchi: ['mirch', 'chilli'],
  namak: ['salt', 'namak'],
  chawal: ['rice', 'chawal'],
  pyaaz: ['pyaaz', 'onion'],
  aloo: ['aloo', 'potato'],
  tamatar: ['tamatar', 'tomato'],
  tel: ['oil', 'tel'],
};

export const QuickAddModal: React.FC<Props> = ({
  open,
  onClose,
  products,
  locations,
  units,
  groups,
  onSaved,
}) => {
  const [mode, setMode] = useState<'purchase' | 'new_product'>('purchase');
  const [productSearch, setProductSearch] = useState('');
  const [productId, setProductId] = useState<number>(0);
  const [amount, setAmount] = useState('1');
  const [bbd, setBbd] = useState('');
  const [price, setPrice] = useState('');
  const [locationId, setLocationId] = useState<number>(0);

  // New Product state
  const [newName, setNewName] = useState('');
  const [newUnitId, setNewUnitId] = useState<number>(0);
  const [newGroupId, setNewGroupId] = useState<number>(0);
  const [minStock, setMinStock] = useState('1');
  const [defaultBbdDays, setDefaultBbdDays] = useState('14');
  const [error, setError] = useState<string | null>(null);

  // Sync defaults whenever modal opens or master lists load
  useEffect(() => {
    if (!open) return;
    setError(null);
    if (products.length > 0 && (!productId || !products.some((p) => p.id === productId))) {
      setProductId(products[0].id);
      setLocationId(products[0].location_id);
    } else if (locations.length > 0 && !locationId) {
      setLocationId(locations[0].id);
    }
    if (units.length > 0 && !newUnitId) setNewUnitId(units[0].id);
    if (groups.length > 0 && !newGroupId) setNewGroupId(groups[0].id);
  }, [open, products, locations, units, groups]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return products;
    const hints = HINGLISH_HINTS[q] || [];
    return products.filter((p) => {
      const name = p.name.toLowerCase();
      return name.includes(q) || hints.some((h) => name.includes(h));
    });
  }, [products, productSearch]);

  // Keep selected productId valid when search filters the list
  useEffect(() => {
    if (filteredProducts.length > 0 && !filteredProducts.some((p) => p.id === productId)) {
      setProductId(filteredProducts[0].id);
      setLocationId(filteredProducts[0].location_id);
    }
  }, [filteredProducts, productId]);

  const matchingExistingForNewName = useMemo(() => {
    const q = newName.trim().toLowerCase();
    if (q.length < 3) return null;
    const hints = HINGLISH_HINTS[q] || [];
    return (
      products.find((p) => {
        const name = p.name.toLowerCase();
        return name.includes(q) || hints.some((h) => name.includes(h));
      }) || null
    );
  }, [newName, products]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-3xl border border-white/15 bg-[#0d1411] p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <PackagePlus className="h-5 w-5" />
            </div>
            <h2 className="text-base font-semibold text-white">Purchase or Register Product</h2>
          </div>
          <button onClick={onClose} className="rounded-xl p-2 text-zinc-400 hover:bg-white/10 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 flex gap-2 rounded-2xl bg-black/40 p-1">
          <button
            type="button"
            onClick={() => setMode('purchase')}
            className={`flex-1 rounded-xl py-2 text-xs font-semibold transition ${
              mode === 'purchase' ? 'bg-emerald-500 text-zinc-950' : 'text-zinc-400 hover:text-white'
            }`}
          >
            Add Stock to Product
          </button>
          <button
            type="button"
            onClick={() => setMode('new_product')}
            className={`flex-1 rounded-xl py-2 text-xs font-semibold transition ${
              mode === 'new_product' ? 'bg-emerald-500 text-zinc-950' : 'text-zinc-400 hover:text-white'
            }`}
          >
            Create New Product
          </button>
        </div>

        {error && (
          <div className="mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-200">
            {error}
          </div>
        )}

        {mode === 'purchase' ? (
          <form
            className="mt-4 space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              setError(null);
              if (!productId) {
                setError('Please select a product.');
                return;
              }
              try {
                await api.addProductStock(productId, {
                  amount: Number(amount) || 1,
                  best_before_date: bbd || undefined,
                  price: price ? Number(price) : undefined,
                  location_id: locationId || undefined,
                });
                const pName = products.find((p) => p.id === productId)?.name ?? 'item';
                setAmount('1');
                setBbd('');
                setPrice('');
                setProductSearch('');
                onSaved(`Added ${amount}x ${pName}`);
                onClose();
              } catch (err: any) {
                setError(err.message);
              }
            }}
          >
            <div>
              <label className="mb-1 block text-xs text-zinc-400">Find Product (English or Hinglish, e.g. chini, doodh)</label>
              <div className="relative mb-2">
                <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="Type chini, doodh, atta, paneer..."
                  className="w-full rounded-xl border border-white/15 bg-black/40 py-2 pl-9 pr-3 text-xs text-white placeholder-zinc-500 outline-none focus:border-emerald-500"
                />
              </div>
              <select
                value={productId}
                onChange={(e) => {
                  const id = Number(e.target.value);
                  setProductId(id);
                  const found = products.find((p) => p.id === id);
                  if (found) setLocationId(found.location_id);
                }}
                className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2.5 text-sm text-white"
              >
                {filteredProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Amount</label>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2.5 font-mono-num text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Location</label>
                <select
                  value={locationId}
                  onChange={(e) => setLocationId(Number(e.target.value))}
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2.5 text-sm text-white"
                >
                  {locations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Best Before Date</label>
                <input
                  type="date"
                  value={bbd}
                  onChange={(e) => setBbd(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2.5 font-mono-num text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Price (₹ INR)</label>
                <input
                  type="number"
                  step="0.5"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2.5 font-mono-num text-sm text-white"
                />
              </div>
            </div>
            <button
              type="submit"
              className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 py-3 text-sm font-semibold text-zinc-950 hover:bg-emerald-400"
            >
              <Plus className="h-4 w-4" />
              Add to Grocy Stock
            </button>
          </form>
        ) : (
          <form
            className="mt-4 space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              setError(null);
              try {
                const created = await api.createEntity<Product>('products', {
                  name: newName.trim(),
                  location_id: locationId || locations[0]?.id || 1,
                  qu_id_purchase: newUnitId || units[0]?.id || 1,
                  qu_id_stock: newUnitId || units[0]?.id || 1,
                  product_group_id: newGroupId || groups[0]?.id || 1,
                  min_stock_amount: Number(minStock) || 0,
                  default_best_before_days: Number(defaultBbdDays) || 14,
                });
                if (Number(amount) > 0) {
                  await api.addProductStock(created.id, {
                    amount: Number(amount),
                    location_id: locationId || created.location_id,
                  });
                }
                const savedName = newName.trim();
                setNewName('');
                setAmount('1');
                onSaved(`Created product "${savedName}"`);
                onClose();
              } catch (err: any) {
                setError(err.message);
              }
            }}
          >
            <div>
              <label className="mb-1 block text-xs text-zinc-400">Product Name</label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Chini (Sugar), Suji (Rava), Hing"
                className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2.5 text-sm text-white"
              />
              {matchingExistingForNewName && (
                <div className="mt-2 flex items-center justify-between rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  <span>Already in catalog: <strong>{matchingExistingForNewName.name}</strong></span>
                  <button
                    type="button"
                    onClick={() => {
                      setProductId(matchingExistingForNewName.id);
                      setLocationId(matchingExistingForNewName.location_id);
                      setMode('purchase');
                    }}
                    className="rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-zinc-950"
                  >
                    Use Existing
                  </button>
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Default Location</label>
                <select
                  value={locationId}
                  onChange={(e) => setLocationId(Number(e.target.value))}
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2.5 text-sm text-white"
                >
                  {locations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Quantity Unit</label>
                <select
                  value={newUnitId}
                  onChange={(e) => setNewUnitId(Number(e.target.value))}
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2.5 text-sm text-white"
                >
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Group</label>
                <select
                  value={newGroupId}
                  onChange={(e) => setNewGroupId(Number(e.target.value))}
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-2.5 py-2.5 text-xs text-white"
                >
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Min Stock</label>
                <input
                  type="number"
                  value={minStock}
                  onChange={(e) => setMinStock(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2.5 font-mono-num text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Initial Qty</label>
                <input
                  type="number"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2.5 font-mono-num text-sm text-white"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-400">Default Best Before Days</label>
              <input
                type="number"
                value={defaultBbdDays}
                onChange={(e) => setDefaultBbdDays(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2.5 font-mono-num text-sm text-white"
              />
            </div>
            <button
              type="submit"
              className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 py-3 text-sm font-semibold text-zinc-950 hover:bg-emerald-400"
            >
              <Plus className="h-4 w-4" />
              Create Product & Stock
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

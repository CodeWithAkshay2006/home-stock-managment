import React, { useEffect, useState } from 'react';
import type { Location, ProductDetailsResponse } from '@home-stock/shared';
import { ArrowRightLeft, Calendar, MapPin, PackageOpen, Plus, Trash2, X } from 'lucide-react';
import { api } from '../lib/api';

interface Props {
  productId: number | null;
  locations: Location[];
  onClose: () => void;
  onChanged: (msg: string, txId?: string) => void;
}

export const ProductDetailDrawer: React.FC<Props> = ({
  productId,
  locations,
  onClose,
  onChanged,
}) => {
  const [details, setDetails] = useState<ProductDetailsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [addAmount, setAddAmount] = useState('1');
  const [addBbd, setAddBbd] = useState('');
  const [transferTo, setTransferTo] = useState<number>(1);
  const [invCount, setInvCount] = useState('');

  const load = async () => {
    if (!productId) return;
    setLoading(true);
    try {
      const det = await api.getProductDetails(productId);
      setDetails(det);
      setInvCount(String(det.stock_amount));
      const altLoc = locations.find((l) => l.id !== det.product.location_id);
      if (altLoc) setTransferTo(altLoc.id);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [productId]);

  if (!productId) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-xs">
      <div className="flex h-full w-full max-w-xl flex-col border-l border-white/15 bg-[#0c120f] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
              Grocy Product Ledger
            </p>
            <h2 className="text-lg font-semibold text-white">
              {details?.product.name ?? 'Loading...'}
            </h2>
          </div>
          <button onClick={onClose} className="rounded-xl p-2 text-zinc-400 hover:bg-white/10 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {loading || !details ? (
            <div className="py-12 text-center text-sm text-zinc-400">Loading product stock lots...</div>
          ) : (
            <>
              {/* Metrics Row */}
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                  <p className="text-[11px] text-zinc-400">In Stock</p>
                  <p className="mt-1 font-mono-num text-xl font-semibold text-emerald-300">
                    {details.stock_amount}{' '}
                    <span className="text-xs font-normal text-zinc-400">
                      {details.quantity_unit_stock?.name_plural}
                    </span>
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                  <p className="text-[11px] text-zinc-400">Opened</p>
                  <p className="mt-1 font-mono-num text-xl font-semibold text-amber-300">
                    {details.stock_amount_opened}
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                  <p className="text-[11px] text-zinc-400">Est. Value</p>
                  <p className="mt-1 font-mono-num text-xl font-semibold text-zinc-100">
                    ₹{details.stock_value.toFixed(0)}
                  </p>
                </div>
              </div>

              {/* Quick Actions */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Quick Stock Actions</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <button
                    onClick={async () => {
                      const res = await api.consumeProductStock(details.product.id, { amount: 1 });
                      await load();
                      onChanged(`Consumed 1x ${details.product.name}`, res.transaction_id);
                    }}
                    disabled={details.stock_amount <= 0}
                    className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-white hover:bg-white/10 disabled:opacity-40"
                  >
                    -1 Consume
                  </button>
                  <button
                    onClick={async () => {
                      const res = await api.openProductStock(details.product.id, { amount: 1 });
                      await load();
                      onChanged(`Opened 1x ${details.product.name}`, res.transaction_id);
                    }}
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-300 hover:bg-amber-500/20"
                  >
                    <PackageOpen className="h-3.5 w-3.5" />
                    Open 1
                  </button>
                  <button
                    onClick={async () => {
                      const res = await api.consumeProductStock(details.product.id, { amount: 1, spoiled: true });
                      await load();
                      onChanged(`Marked 1x ${details.product.name} spoiled`, res.transaction_id);
                    }}
                    disabled={details.stock_amount <= 0}
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/20 disabled:opacity-40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Spoiled
                  </button>
                  <button
                    onClick={async () => {
                      await api.createEntity('shopping_list', {
                        shopping_list_id: 1,
                        product_id: details.product.id,
                        amount: 1,
                        qu_id: details.product.qu_id_purchase,
                      });
                      onChanged(`Added ${details.product.name} to shopping list`);
                    }}
                    className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
                  >
                    + Shop List
                  </button>
                </div>

                {/* Add Stock Form */}
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const res = await api.addProductStock(details.product.id, {
                      amount: Number(addAmount) || 1,
                      best_before_date: addBbd || undefined,
                    });
                    await load();
                    onChanged(`Added ${addAmount}x ${details.product.name}`, res.transaction_id);
                  }}
                  className="flex flex-wrap gap-2 pt-2 border-t border-white/8"
                >
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={addAmount}
                    onChange={(e) => setAddAmount(e.target.value)}
                    className="w-20 rounded-xl border border-white/15 bg-black/40 px-3 py-2 font-mono-num text-xs text-white"
                  />
                  <input
                    type="date"
                    value={addBbd}
                    onChange={(e) => setAddBbd(e.target.value)}
                    className="flex-1 rounded-xl border border-white/15 bg-black/40 px-3 py-2 font-mono-num text-xs text-white"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Purchase
                  </button>
                </form>

                {/* Transfer & Inventory Correction */}
                <div className="grid grid-cols-1 gap-2 pt-2 border-t border-white/8 sm:grid-cols-2">
                  <div className="flex gap-1.5">
                    <select
                      value={transferTo}
                      onChange={(e) => setTransferTo(Number(e.target.value))}
                      className="flex-1 rounded-xl border border-white/15 bg-black/40 px-2.5 py-2 text-xs text-white"
                    >
                      {locations.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                    </select>
                    <button
                      onClick={async () => {
                        const fromId = details.stock_entries[0]?.location_id ?? details.product.location_id;
                        if (fromId === transferTo) return;
                        await api.transferProductStock(details.product.id, {
                          amount: 1,
                          location_id_from: fromId,
                          location_id_to: transferTo,
                        });
                        await load();
                        onChanged(`Transferred 1x ${details.product.name}`);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs text-zinc-200 hover:bg-white/10"
                    >
                      <ArrowRightLeft className="h-3.5 w-3.5" />
                      Move 1
                    </button>
                  </div>

                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={invCount}
                      onChange={(e) => setInvCount(e.target.value)}
                      className="w-24 rounded-xl border border-white/15 bg-black/40 px-2.5 py-2 font-mono-num text-xs text-white"
                    />
                    <button
                      onClick={async () => {
                        await api.inventoryProductStock(details.product.id, {
                          new_amount: Number(invCount) || 0,
                        });
                        await load();
                        onChanged(`Adjusted ${details.product.name} count to ${invCount}`);
                      }}
                      className="flex-1 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs text-zinc-200 hover:bg-white/10"
                    >
                      Set Count
                    </button>
                  </div>
                </div>
              </div>

              {/* Stock Entries (Lots) */}
              <div>
                <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Active Stock Lots (FIFO Order)
                </h3>
                <div className="space-y-2">
                  {details.stock_entries.length === 0 ? (
                    <p className="rounded-2xl border border-white/8 bg-white/[0.02] p-4 text-xs text-zinc-500">
                      No active lots in stock.
                    </p>
                  ) : (
                    details.stock_entries.map((entry) => (
                      <div
                        key={entry.id}
                        className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono-num text-sm font-semibold text-white">
                              {entry.amount} {details.quantity_unit_stock?.name_plural}
                            </span>
                            {entry.open === 1 && (
                              <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                                Opened
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-zinc-400">
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3 w-3" />
                              {entry.location_name || details.location?.name}
                            </span>
                            <span className="inline-flex items-center gap-1 font-mono-num">
                              <Calendar className="h-3 w-3" />
                              Exp: {entry.best_before_date || 'Never'}
                            </span>
                          </div>
                        </div>
                        <span className="font-mono-num text-[11px] text-zinc-500">{entry.stock_id}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Barcodes */}
              {details.product_barcodes.length > 0 && (
                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Mapped Barcodes
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {details.product_barcodes.map((b) => (
                      <span
                        key={b.id}
                        className="rounded-xl border border-white/10 bg-black/30 px-3 py-1.5 font-mono-num text-xs text-zinc-300"
                      >
                        {b.barcode} {b.note ? `· ${b.note}` : ''}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

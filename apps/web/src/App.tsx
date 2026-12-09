import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  CurrentBatteryResponse,
  CurrentChoreResponse,
  CurrentStockResponse,
  CurrentVolatilStockResponse,
  Equipment,
  Location,
  MealPlanEntry,
  Product,
  ProductGroup,
  QuantityUnit,
  ReaSystemMap,
  ReaVoiceAnalysis,
  RecipeFulfillmentResponse,
  ShoppingListItem,
  StockLogEntry,
  Task,
  WhisperStatus,
} from '@home-stock/shared';
import {
  AlertCircle,
  BatteryCharging,
  CalendarDays,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  Cpu,
  Flame,
  History,
  LayoutDashboard,
  MapPin,
  Mic,
  Minus,
  Package,
  PackageOpen,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  ShoppingCart,
  Sparkles,
  Trash2,
  Wrench,
} from 'lucide-react';
import { api } from './lib/api';
import { BarcodeModal } from './components/BarcodeModal';
import { ProductDetailDrawer } from './components/ProductDetailDrawer';
import { QuickAddModal } from './components/QuickAddModal';
import { ReaProvenanceCard } from './components/ReaProvenanceCard';
import { ReaSystemMapView } from './components/ReaSystemMapView';
import { WhisperVoiceModal } from './components/WhisperVoiceModal';

type TabId =
  | 'overview'
  | 'pantry'
  | 'voice'
  | 'shopping'
  | 'recipes'
  | 'ops'
  | 'journal'
  | 'rea';

interface ToastState {
  message: string;
  txId?: string;
}

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  // Domain state
  const [stock, setStock] = useState<CurrentStockResponse[]>([]);
  const [volatile, setVolatile] = useState<CurrentVolatilStockResponse | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [units, setUnits] = useState<QuantityUnit[]>([]);
  const [groups, setGroups] = useState<ProductGroup[]>([]);
  const [shoppingItems, setShoppingItems] = useState<ShoppingListItem[]>([]);
  const [recipes, setRecipes] = useState<RecipeFulfillmentResponse[]>([]);
  const [mealPlan, setMealPlan] = useState<MealPlanEntry[]>([]);
  const [chores, setChores] = useState<CurrentChoreResponse[]>([]);
  const [batteries, setBatteries] = useState<CurrentBatteryResponse[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [equipment, setEquipment] = useState<Equipment[]>([]);
  const [journal, setJournal] = useState<StockLogEntry[]>([]);
  const [whisperStatus, setWhisperStatus] = useState<WhisperStatus | null>(null);
  const [voiceHistory, setVoiceHistory] = useState<ReaVoiceAnalysis[]>([]);
  const [systemMap, setSystemMap] = useState<ReaSystemMap | null>(null);

  // Filters & Modals
  const [searchQuery, setSearchQuery] = useState('');
  const [locationFilter, setLocationFilter] = useState<number | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedProductId, setSelectedProductId] = useState<number | null>(null);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [barcodeOpen, setBarcodeOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickVoiceInput, setQuickVoiceInput] = useState('');
  const [quickVoiceResult, setQuickVoiceResult] = useState<ReaVoiceAnalysis | null>(null);
  const [newShopNote, setNewShopNote] = useState('');
  const [newTaskName, setNewTaskName] = useState('');
  const [serverModalOpen, setServerModalOpen] = useState(false);
  const [serverUrlInput, setServerUrlInput] = useState(api.getBaseUrl());

  const showToast = (message: string, txId?: string) => {
    setToast({ message, txId });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 5000);
  };

  const refreshAll = useCallback(async () => {
    try {
      setError(null);
      const [
        st,
        vol,
        prods,
        locs,
        qus,
        grps,
        shop,
        recs,
        meals,
        chrs,
        bats,
        tsks,
        eqp,
        jrn,
        ws,
        vh,
        smap,
      ] = await Promise.all([
        api.getStock(),
        api.getVolatileStock(),
        api.getProducts(),
        api.getLocations(),
        api.getQuantityUnits(),
        api.getProductGroups(),
        api.getShoppingListItems(),
        api.getRecipesFulfillment(),
        api.getMealPlan(),
        api.getChores(),
        api.getBatteries(),
        api.getTasks(),
        api.getEquipment(),
        api.getStockJournal(),
        api.getWhisperStatus(),
        api.getVoiceHistory(),
        api.getReaSystemMap(),
      ]);
      setStock(st);
      setVolatile(vol);
      setProducts(prods);
      setLocations(locs);
      setUnits(qus);
      setGroups(grps);
      setShoppingItems(shop);
      setRecipes(recs);
      setMealPlan(meals);
      setChores(chrs);
      setBatteries(bats);
      setTasks(tsks);
      setEquipment(eqp);
      setJournal(jrn);
      setWhisperStatus(ws);
      setVoiceHistory(vh);
      setSystemMap(smap);
    } catch (err: any) {
      setError(err.message || 'Unable to connect to Grocy Studio backend on port 8000');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  // Keyboard shortcut Cmd/Ctrl + K for Voice Studio
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setVoiceOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const filteredStock = useMemo(() => {
    return stock.filter((item) => {
      if (locationFilter !== 'all' && item.product.location_id !== locationFilter) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const nameMatch = item.product.name.toLowerCase().includes(q);
        const locMatch = item.location?.name?.toLowerCase().includes(q);
        const grpMatch = item.product_group?.name?.toLowerCase().includes(q);
        if (!nameMatch && !locMatch && !grpMatch) return false;
      }
      return true;
    });
  }, [stock, locationFilter, statusFilter, searchQuery]);

  const activeShopCount = shoppingItems.filter((i) => i.done === 0).length;
  const dueChoresCount = chores.filter((c) => c.is_due).length;
  const openTasksCount = tasks.filter((t) => t.done === 0).length;

  const statusBadge = (item: CurrentStockResponse) => {
    const d = item.days_until_best_before;
    switch (item.status) {
      case 'expired':
        return (
          <span className="rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-0.5 font-mono-num text-[11px] font-semibold text-rose-300">
            Expired {d !== null && d !== undefined ? `${Math.abs(d)}d ago` : ''}
          </span>
        );
      case 'overdue':
        return (
          <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 font-mono-num text-[11px] font-semibold text-amber-300">
            Due Today
          </span>
        );
      case 'due_soon':
        return (
          <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-0.5 font-mono-num text-[11px] font-medium text-amber-200">
            In {d}d
          </span>
        );
      default:
        return (
          <span className="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 font-mono-num text-[11px] text-emerald-300">
            {d !== null && d !== undefined ? `${d}d fresh` : 'No expiry'}
          </span>
        );
    }
  };

  const handleQuickVoiceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickVoiceInput.trim()) return;
    const res = await api.executeVoiceCommand(quickVoiceInput, 'text_command');
    setQuickVoiceResult(res);
    if (res.executed) {
      setQuickVoiceInput('');
      await refreshAll();
      showToast(res.inference.summary, res.transaction_id || undefined);
    }
  };

  const navItems: Array<{ id: TabId; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'overview', label: 'Overview', icon: <LayoutDashboard className="h-4 w-4" /> },
    { id: 'pantry', label: 'Pantry', icon: <Package className="h-4 w-4" />, badge: stock.length },
    { id: 'voice', label: 'Whisper Voice', icon: <Mic className="h-4 w-4" /> },
    { id: 'shopping', label: 'Shopping', icon: <ShoppingCart className="h-4 w-4" />, badge: activeShopCount },
    { id: 'recipes', label: 'Recipes & Plan', icon: <ChefHat className="h-4 w-4" /> },
    { id: 'ops', label: 'Household Ops', icon: <Wrench className="h-4 w-4" />, badge: dueChoresCount + openTasksCount },
    { id: 'journal', label: 'Stock Journal', icon: <History className="h-4 w-4" /> },
    { id: 'rea', label: 'REA System Map', icon: <Sparkles className="h-4 w-4" /> },
  ];

  return (
    <div className="min-h-screen bg-[#090d0b] text-[#f3f4ef] flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:border-r md:border-white/10 md:bg-[#0b110e] md:p-4">
        <div className="flex items-center gap-3 px-2 py-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-emerald-600 text-zinc-950 shadow-lg shadow-emerald-500/20">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-xl leading-none text-white">Grocy Studio</h1>
            <p className="mt-1 text-[11px] text-zinc-400">Home Stock OS · Whisper · REA</p>
          </div>
        </div>

        <nav className="mt-6 flex-1 space-y-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex w-full items-center justify-between rounded-2xl px-3.5 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                    : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-100 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-3">
                  {item.icon}
                  {item.label}
                </span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="rounded-full bg-white/10 px-2 py-0.5 font-mono-num text-[11px] text-zinc-200">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="mt-4 rounded-2xl border border-white/10 bg-black/30 p-3.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-medium text-zinc-300">Whisper Voice</span>
            <span className="inline-flex h-2 w-2 rounded-full bg-emerald-400" />
          </div>
          <p className="mt-1 text-[11px] text-zinc-500">
            Press <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono-num text-zinc-300">⌘K</kbd> anytime to
            speak a Grocy command.
          </p>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 pb-24 md:pb-8">
        {/* Top Header */}
        <header className="sticky top-0 z-30 border-b border-white/10 bg-[#090d0b]/85 px-4 py-3.5 backdrop-blur-xl md:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500 text-zinc-950 md:hidden">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-display text-2xl leading-none text-white">
                  {navItems.find((n) => n.id === activeTab)?.label}
                </h2>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setVoiceOpen(true)}
                className="inline-flex items-center gap-2 rounded-2xl border border-emerald-500/35 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25"
              >
                <Mic className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Speak Command</span>
              </button>
              <button
                onClick={() => setBarcodeOpen(true)}
                className="inline-flex items-center gap-2 rounded-2xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-zinc-200 transition hover:bg-white/10"
              >
                <QrCode className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Scan</span>
              </button>
              <button
                onClick={() => setQuickAddOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-2xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400"
              >
                <Plus className="h-4 w-4" />
                <span>Add Stock</span>
              </button>
              <button
                onClick={() => setServerModalOpen(true)}
                className={`inline-flex items-center gap-1.5 rounded-2xl border px-3 py-2 text-xs font-medium transition ${
                  error
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                    : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
                }`}
                title="Configure Render Backend API URL"
              >
                <Server className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">{error ? 'Connect API' : 'API Live'}</span>
              </button>
              <button
                onClick={refreshAll}
                className="rounded-2xl border border-white/10 bg-white/5 p-2 text-zinc-400 transition hover:text-white"
                title="Refresh data"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 p-4 md:p-8">
          {error && (
            <div className="flex items-center justify-between rounded-2xl border border-rose-500/35 bg-rose-500/10 p-4 text-sm text-rose-200">
              <span className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 text-rose-400" />
                {error}
              </span>
              <button onClick={refreshAll} className="rounded-xl bg-rose-500/20 px-3 py-1 text-xs font-semibold">
                Retry
              </button>
            </div>
          )}

          {/* OVERVIEW TAB */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Natural Language Whisper Command Hero */}
              <div className="rounded-3xl border border-emerald-500/25 bg-gradient-to-br from-emerald-950/40 via-[#0e1612] to-[#0b100e] p-5 md:p-6">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                      <Sparkles className="h-3 w-3" />
                      Whisper + REA Instant Command Bar
                    </span>
                    <h3 className="mt-2 font-display text-3xl text-white">
                      Speak or type what changed in your home.
                    </h3>
                  </div>
                  <button
                    onClick={() => setVoiceOpen(true)}
                    className="inline-flex items-center justify-center gap-2 self-start rounded-2xl bg-emerald-500 px-5 py-3 text-sm font-semibold text-zinc-950 shadow-lg shadow-emerald-500/25 transition hover:bg-emerald-400"
                  >
                    <Mic className="h-4 w-4" />
                    Open Voice Studio
                  </button>
                </div>

                <form onSubmit={handleQuickVoiceSubmit} className="mt-4 flex gap-2">
                  <input
                    type="text"
                    value={quickVoiceInput}
                    onChange={(e) => setQuickVoiceInput(e.target.value)}
                    placeholder='Try: "Fridge mein 2 litre doodh add karo" or "1 packet paneer use kar liya"'
                    className="flex-1 rounded-2xl border border-white/15 bg-black/45 px-4 py-3 text-sm text-white placeholder-zinc-500 outline-none focus:border-emerald-500"
                  />
                  <button
                    type="submit"
                    className="rounded-2xl border border-emerald-500/30 bg-emerald-500/20 px-5 py-3 text-sm font-semibold text-emerald-200 transition hover:bg-emerald-500/30"
                  >
                    Execute
                  </button>
                </form>

                {quickVoiceResult && (
                  <div className="mt-4">
                    <ReaProvenanceCard
                      analysis={quickVoiceResult}
                      onConfirmExecute={async (a) => {
                        const res = await api.executeVoiceCommand(a.observation.raw_transcript, 'text_command', true);
                        setQuickVoiceResult(res);
                        await refreshAll();
                      }}
                      onUndo={async (a) => {
                        if (a.transaction_id) {
                          await api.undoStockTransaction(a.transaction_id);
                          await refreshAll();
                          showToast('Undid voice transaction');
                        }
                      }}
                    />
                  </div>
                )}
              </div>

              {/* Bento KPIs */}
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <button
                  onClick={() => {
                    setStatusFilter('all');
                    setActiveTab('pantry');
                  }}
                  className="rounded-3xl border border-white/10 bg-white/[0.03] p-5 text-left transition hover:border-emerald-500/35"
                >
                  <p className="text-xs text-zinc-400">Products In Stock</p>
                  <p className="mt-2 font-mono-num text-3xl font-bold text-white">{stock.length}</p>
                  <p className="mt-1 text-[11px] text-emerald-400">Across {locations.length} locations</p>
                </button>

                <button
                  onClick={() => {
                    setStatusFilter('due_soon');
                    setActiveTab('pantry');
                  }}
                  className="rounded-3xl border border-amber-500/20 bg-amber-500/[0.04] p-5 text-left transition hover:border-amber-500/40"
                >
                  <p className="text-xs text-amber-200/80">Due Soon (≤5d)</p>
                  <p className="mt-2 font-mono-num text-3xl font-bold text-amber-300">
                    {volatile?.due_products.length ?? 0}
                  </p>
                  <p className="mt-1 text-[11px] text-amber-200/60">Prioritize in meal plan</p>
                </button>

                <button
                  onClick={() => {
                    setStatusFilter('expired');
                    setActiveTab('pantry');
                  }}
                  className="rounded-3xl border border-rose-500/20 bg-rose-500/[0.04] p-5 text-left transition hover:border-rose-500/40"
                >
                  <p className="text-xs text-rose-200/80">Expired / Overdue</p>
                  <p className="mt-2 font-mono-num text-3xl font-bold text-rose-300">
                    {(volatile?.expired_products.length ?? 0) + (volatile?.overdue_products.length ?? 0)}
                  </p>
                  <p className="mt-1 text-[11px] text-rose-200/60">Needs attention</p>
                </button>

                <button
                  onClick={() => setActiveTab('shopping')}
                  className="rounded-3xl border border-sky-500/20 bg-sky-500/[0.04] p-5 text-left transition hover:border-sky-500/40"
                >
                  <p className="text-xs text-sky-200/80">Below Min Stock</p>
                  <p className="mt-2 font-mono-num text-3xl font-bold text-sky-300">
                    {volatile?.missing_products.length ?? 0}
                  </p>
                  <p className="mt-1 text-[11px] text-sky-200/60">{activeShopCount} items on shopping list</p>
                </button>
              </div>

              {/* Volatile Attention + Ready Recipes */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-5">
                  <div className="mb-4 flex items-center justify-between">
                    <h4 className="flex items-center gap-2 text-sm font-semibold text-white">
                      <Flame className="h-4 w-4 text-amber-400" />
                      Freshness & Restock Queue
                    </h4>
                    <button
                      onClick={async () => {
                        const r = await api.addMissingToShoppingList();
                        await refreshAll();
                        showToast(`Added ${r.added} missing products to shopping list`);
                      }}
                      className="rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-200 hover:bg-white/10"
                    >
                      + Auto-fill Missing
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {[...(volatile?.expired_products ?? []), ...(volatile?.due_products ?? [])]
                      .slice(0, 5)
                      .map((item) => (
                        <div
                          key={item.product_id}
                          className="flex items-center justify-between rounded-2xl border border-white/8 bg-black/25 px-4 py-3"
                        >
                          <div
                            className="cursor-pointer"
                            onClick={() => setSelectedProductId(item.product_id)}
                          >
                            <p className="text-sm font-medium text-white">{item.product.name}</p>
                            <p className="text-xs text-zinc-400">
                              {item.amount} {item.quantity_unit_stock?.name_plural} · {item.location?.name}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            {statusBadge(item)}
                            <button
                              onClick={async () => {
                                const res = await api.consumeProductStock(item.product_id, { amount: 1 });
                                await refreshAll();
                                showToast(`Consumed 1x ${item.product.name}`, res.transaction_id);
                              }}
                              className="rounded-xl border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-zinc-200 hover:bg-white/10"
                            >
                              Use 1
                            </button>
                          </div>
                        </div>
                      ))}

                    {volatile?.missing_products.map((m) => (
                      <div
                        key={`miss-${m.id}`}
                        className="flex items-center justify-between rounded-2xl border border-sky-500/20 bg-sky-500/5 px-4 py-3"
                      >
                        <div>
                          <p className="text-sm font-medium text-white">{m.name}</p>
                          <p className="text-xs text-sky-300">Missing {m.amount_missing} below minimum</p>
                        </div>
                        <button
                          onClick={async () => {
                            await api.createEntity('shopping_list', {
                              shopping_list_id: 1,
                              product_id: m.id,
                              amount: m.amount_missing,
                            });
                            await refreshAll();
                            showToast(`Added ${m.name} to shopping list`);
                          }}
                          className="rounded-xl bg-sky-500/20 px-3 py-1 text-xs font-medium text-sky-200 hover:bg-sky-500/30"
                        >
                          + Shop
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Cookable Recipes + Upcoming Ops */}
                <div className="space-y-6">
                  <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-5">
                    <div className="mb-3 flex items-center justify-between">
                      <h4 className="flex items-center gap-2 text-sm font-semibold text-white">
                        <ChefHat className="h-4 w-4 text-emerald-400" />
                        Recipe Fulfillment
                      </h4>
                      <button
                        onClick={() => setActiveTab('recipes')}
                        className="text-xs text-emerald-400 hover:underline"
                      >
                        View all
                      </button>
                    </div>
                    <div className="space-y-2.5">
                      {recipes.slice(0, 3).map((r) => (
                        <div
                          key={r.recipe_id}
                          className="flex items-center justify-between rounded-2xl border border-white/8 bg-black/25 px-4 py-3"
                        >
                          <div>
                            <p className="text-sm font-medium text-white">{r.recipe?.name}</p>
                            <p className="text-xs text-zinc-400">
                              {r.need_fulfilled
                                ? 'All ingredients in stock'
                                : `${r.missing_products_count} missing ingredient(s)`}
                            </p>
                          </div>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                              r.need_fulfilled
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-amber-500/20 text-amber-300'
                            }`}
                          >
                            {r.need_fulfilled ? 'Ready' : 'Partial'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-5">
                    <div className="mb-3 flex items-center justify-between">
                      <h4 className="flex items-center gap-2 text-sm font-semibold text-white">
                        <Clock className="h-4 w-4 text-violet-400" />
                        Due Chores & Batteries
                      </h4>
                      <button onClick={() => setActiveTab('ops')} className="text-xs text-emerald-400 hover:underline">
                        Open Ops
                      </button>
                    </div>
                    <div className="space-y-2">
                      {chores
                        .filter((c) => c.is_due)
                        .slice(0, 2)
                        .map((c) => (
                          <div
                            key={c.chore_id}
                            className="flex items-center justify-between rounded-2xl border border-white/8 bg-black/25 px-4 py-2.5"
                          >
                            <span className="text-xs font-medium text-zinc-200">{c.chore_name}</span>
                            <button
                              onClick={async () => {
                                await api.executeChore(c.chore_id);
                                await refreshAll();
                                showToast(`Executed chore: ${c.chore_name}`);
                              }}
                              className="rounded-xl bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/30"
                            >
                              Done
                            </button>
                          </div>
                        ))}
                      {batteries
                        .filter((b) => b.is_due)
                        .slice(0, 2)
                        .map((b) => (
                          <div
                            key={b.battery_id}
                            className="flex items-center justify-between rounded-2xl border border-white/8 bg-black/25 px-4 py-2.5"
                          >
                            <span className="text-xs font-medium text-zinc-200">
                              Battery: {b.battery_name}
                            </span>
                            <button
                              onClick={async () => {
                                await api.chargeBattery(b.battery_id);
                                await refreshAll();
                                showToast(`Charged ${b.battery_name}`);
                              }}
                              className="rounded-xl bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/30"
                            >
                              Charge
                            </button>
                          </div>
                        ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* PANTRY & STOCK TAB */}
          {activeTab === 'pantry' && (
            <div className="space-y-5">
              {/* Filter Bar */}
              <div className="flex flex-col gap-3 rounded-3xl border border-white/10 bg-white/[0.02] p-4 md:flex-row md:items-center md:justify-between">
                <div className="relative flex-1">
                  <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search products, locations, or groups..."
                    className="w-full rounded-2xl border border-white/10 bg-black/40 py-2.5 pl-10 pr-4 text-sm text-white placeholder-zinc-500 outline-none focus:border-emerald-500"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    onClick={() => setLocationFilter('all')}
                    className={`rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                      locationFilter === 'all'
                        ? 'bg-emerald-500 text-zinc-950'
                        : 'border border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
                    }`}
                  >
                    All Locations
                  </button>
                  {locations.map((loc) => (
                    <button
                      key={loc.id}
                      onClick={() => setLocationFilter(loc.id)}
                      className={`rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                        locationFilter === loc.id
                          ? 'bg-emerald-500 text-zinc-950'
                          : 'border border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
                      }`}
                    >
                      {loc.name}
                    </button>
                  ))}
                </div>
              </div>

              {/* Status Pills */}
              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'all', label: 'All Freshness' },
                  { id: 'fresh', label: 'Fresh' },
                  { id: 'due_soon', label: 'Due Soon' },
                  { id: 'expired', label: 'Expired' },
                ].map((s) => (
                  <button
                    key={s.id}
                    onClick={() => setStatusFilter(s.id)}
                    className={`rounded-full px-3.5 py-1 text-xs font-medium transition ${
                      statusFilter === s.id
                        ? 'border border-emerald-500/40 bg-emerald-500/20 text-emerald-200'
                        : 'border border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              {/* Stock Grid */}
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                {filteredStock.map((item) => (
                  <div
                    key={item.product_id}
                    className="group flex flex-col justify-between rounded-3xl border border-white/10 bg-white/[0.03] p-5 transition hover:border-emerald-500/35 hover:bg-white/[0.05]"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <button
                          onClick={() => setSelectedProductId(item.product_id)}
                          className="text-left"
                        >
                          <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                            {item.product_group?.name || 'Pantry Item'}
                          </p>
                          <h3 className="mt-0.5 text-base font-semibold text-white group-hover:text-emerald-300">
                            {item.product.name}
                          </h3>
                        </button>
                        {statusBadge(item)}
                      </div>

                      <div className="mt-4 flex items-baseline justify-between">
                        <div>
                          <span className="font-mono-num text-2xl font-bold text-white">
                            {item.amount}
                          </span>{' '}
                          <span className="text-xs text-zinc-400">
                            {item.amount === 1
                              ? item.quantity_unit_stock?.name
                              : item.quantity_unit_stock?.name_plural}
                          </span>
                          {item.amount_opened > 0 && (
                            <span className="ml-2 rounded-md bg-amber-500/15 px-1.5 py-0.5 font-mono-num text-[10px] text-amber-300">
                              {item.amount_opened} open
                            </span>
                          )}
                        </div>
                        <span className="inline-flex items-center gap-1 text-xs text-zinc-400">
                          <MapPin className="h-3 w-3 text-emerald-400" />
                          {item.location?.name}
                        </span>
                      </div>
                    </div>

                    <div className="mt-4 flex items-center gap-2 border-t border-white/8 pt-3.5">
                      <button
                        onClick={async () => {
                          const res = await api.consumeProductStock(item.product_id, { amount: 1 });
                          await refreshAll();
                          showToast(`Consumed 1x ${item.product.name}`, res.transaction_id);
                        }}
                        className="flex flex-1 items-center justify-center gap-1 rounded-xl border border-white/10 bg-white/5 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/10"
                      >
                        <Minus className="h-3.5 w-3.5" />1
                      </button>
                      <button
                        onClick={async () => {
                          const res = await api.addProductStock(item.product_id, { amount: 1 });
                          await refreshAll();
                          showToast(`Added 1x ${item.product.name}`, res.transaction_id);
                        }}
                        className="flex flex-1 items-center justify-center gap-1 rounded-xl border border-emerald-500/30 bg-emerald-500/10 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
                      >
                        <Plus className="h-3.5 w-3.5" />1
                      </button>
                      <button
                        onClick={async () => {
                          try {
                            const res = await api.openProductStock(item.product_id, { amount: 1 });
                            await refreshAll();
                            showToast(`Opened 1x ${item.product.name}`, res.transaction_id);
                          } catch (err: any) {
                            showToast(err.message);
                          }
                        }}
                        className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-zinc-300 hover:bg-white/10"
                        title="Mark 1 as opened"
                      >
                        <PackageOpen className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => setSelectedProductId(item.product_id)}
                        className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-zinc-300 hover:bg-white/10"
                      >
                        Lots
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* WHISPER VOICE STUDIO TAB */}
          {activeTab === 'voice' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-emerald-500/25 bg-emerald-950/25 p-6">
                <div>
                  <h3 className="font-display text-3xl text-white">Whisper + REA Voice Command History</h3>
                  <p className="mt-1 text-sm text-zinc-400">
                    Every spoken or typed command is decomposed into Observation → Derivation → Grocy API Inference.
                  </p>
                </div>
                <button
                  onClick={() => setVoiceOpen(true)}
                  className="inline-flex items-center gap-2 rounded-2xl bg-emerald-500 px-5 py-3 text-sm font-semibold text-zinc-950 hover:bg-emerald-400"
                >
                  <Mic className="h-4 w-4" />
                  Launch Mic HUD
                </button>
              </div>

              <div className="space-y-4">
                {voiceHistory.length === 0 ? (
                  <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-10 text-center text-sm text-zinc-400">
                    No voice commands recorded yet. Click "Launch Mic HUD" to speak or run a preset!
                  </div>
                ) : (
                  voiceHistory.map((item) => (
                    <ReaProvenanceCard
                      key={item.command_id}
                      analysis={item}
                      onConfirmExecute={async (a) => {
                        await api.executeVoiceCommand(a.observation.raw_transcript, 'text_command', true);
                        await refreshAll();
                      }}
                      onUndo={async (a) => {
                        if (a.transaction_id) {
                          await api.undoStockTransaction(a.transaction_id);
                          await refreshAll();
                          showToast('Undid transaction');
                        }
                      }}
                    />
                  ))
                )}
              </div>
            </div>
          )}

          {/* SHOPPING LIST TAB */}
          {activeTab === 'shopping' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-white/10 bg-white/[0.02] p-4">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newShopNote.trim()) return;
                    await api.createEntity('shopping_list', {
                      shopping_list_id: 1,
                      note: newShopNote.trim(),
                      amount: 1,
                    });
                    setNewShopNote('');
                    await refreshAll();
                  }}
                  className="flex flex-1 gap-2"
                >
                  <input
                    type="text"
                    value={newShopNote}
                    onChange={(e) => setNewShopNote(e.target.value)}
                    placeholder="Add quick item note to shopping list..."
                    className="flex-1 rounded-2xl border border-white/15 bg-black/40 px-4 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-emerald-500"
                  />
                  <button
                    type="submit"
                    className="rounded-2xl bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
                  >
                    + Add
                  </button>
                </form>

                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={async () => {
                      const r = await api.addMissingToShoppingList();
                      await refreshAll();
                      showToast(`Added ${r.added} missing items`);
                    }}
                    className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs text-zinc-200 hover:bg-white/10"
                  >
                    + Missing Stock
                  </button>
                  <button
                    onClick={async () => {
                      const r = await api.addExpiredToShoppingList();
                      await refreshAll();
                      showToast(`Added ${r.added} expired items`);
                    }}
                    className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs text-zinc-200 hover:bg-white/10"
                  >
                    + Expired Items
                  </button>
                  <button
                    onClick={async () => {
                      await api.clearShoppingList();
                      await refreshAll();
                      showToast('Cleared shopping list');
                    }}
                    className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300 hover:bg-rose-500/20"
                  >
                    Clear List
                  </button>
                </div>
              </div>

              <div className="space-y-2.5">
                {shoppingItems.length === 0 ? (
                  <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-10 text-center text-sm text-zinc-500">
                    Shopping list is empty.
                  </div>
                ) : (
                  shoppingItems.map((item) => (
                    <div
                      key={item.id}
                      className={`flex items-center justify-between rounded-2xl border px-4 py-3.5 transition ${
                        item.done
                          ? 'border-white/5 bg-white/[0.01] opacity-50'
                          : 'border-white/10 bg-white/[0.03]'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <button
                          onClick={async () => {
                            if (!item.done) {
                              const r = await api.purchaseShoppingListItem(item.id);
                              await refreshAll();
                              showToast(`Purchased ${item.product_name || item.note}`, r.transaction_id);
                            }
                          }}
                          className={`flex h-6 w-6 items-center justify-center rounded-lg border transition ${
                            item.done
                              ? 'border-emerald-500 bg-emerald-500 text-zinc-950'
                              : 'border-white/25 hover:border-emerald-400'
                          }`}
                        >
                          {item.done === 1 && <Check className="h-3.5 w-3.5" />}
                        </button>
                        <div>
                          <p className={`text-sm font-medium ${item.done ? 'line-through text-zinc-500' : 'text-white'}`}>
                            {item.product_name || item.note}
                          </p>
                          <p className="text-xs text-zinc-400">
                            Qty: <span className="font-mono-num">{item.amount}</span> {item.qu_name || ''}{' '}
                            {item.product_name && item.note ? `· ${item.note}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {!item.done && item.product_id && (
                          <button
                            onClick={async () => {
                              const r = await api.purchaseShoppingListItem(item.id);
                              await refreshAll();
                              showToast(`Purchased into stock`, r.transaction_id);
                            }}
                            className="rounded-xl bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/30"
                          >
                            Buy → Stock
                          </button>
                        )}
                        <button
                          onClick={async () => {
                            await api.deleteEntity('shopping_list', item.id);
                            await refreshAll();
                          }}
                          className="rounded-xl p-2 text-zinc-500 hover:bg-white/10 hover:text-rose-300"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* RECIPES & MEAL PLAN TAB */}
          {activeTab === 'recipes' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                {recipes.map((rec) => (
                  <div
                    key={rec.recipe_id}
                    className="flex flex-col justify-between rounded-3xl border border-white/10 bg-white/[0.03] p-5"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-display text-2xl text-white">{rec.recipe?.name}</h3>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            rec.need_fulfilled
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {rec.need_fulfilled ? '100% Ready' : `${rec.missing_products_count} Missing`}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-zinc-400">{rec.recipe?.description}</p>

                      <div className="mt-4 space-y-1.5">
                        {rec.ingredients?.map((ing) => (
                          <div
                            key={ing.id}
                            className="flex items-center justify-between rounded-xl bg-black/25 px-3 py-1.5 text-xs"
                          >
                            <span className="text-zinc-200">{ing.product_name}</span>
                            <span
                              className={`font-mono-num ${
                                ing.need_fulfilled ? 'text-emerald-400' : 'text-amber-300'
                              }`}
                            >
                              {ing.stock_amount}/{ing.amount} {ing.qu_name}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="mt-4 flex gap-2 border-t border-white/8 pt-4">
                      <button
                        onClick={async () => {
                          await api.consumeRecipe(rec.recipe_id);
                          await refreshAll();
                          showToast(`Cooked & consumed ${rec.recipe?.name}`);
                        }}
                        className="flex-1 rounded-xl bg-emerald-500 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
                      >
                        Cook & Consume
                      </button>
                      {!rec.need_fulfilled && (
                        <button
                          onClick={async () => {
                            const r = await api.addMissingRecipeProducts(rec.recipe_id);
                            await refreshAll();
                            showToast(`Added ${r.added} missing ingredients`);
                          }}
                          className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs text-zinc-200 hover:bg-white/10"
                        >
                          + Missing
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Meal Plan Strip */}
              <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-5">
                <h4 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
                  <CalendarDays className="h-4 w-4 text-emerald-400" />
                  Upcoming Meal Plan
                </h4>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  {mealPlan.map((mp) => (
                    <div key={mp.id} className="rounded-2xl border border-white/10 bg-black/30 p-4">
                      <p className="font-mono-num text-xs text-emerald-400">{mp.day}</p>
                      <p className="mt-1 text-sm font-semibold text-white">
                        {mp.recipe_name || mp.product_name || mp.note}
                      </p>
                      {mp.note && <p className="mt-1 text-xs text-zinc-400">{mp.note}</p>}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* HOUSEHOLD OPS TAB (Chores, Batteries, Tasks, Equipment) */}
          {activeTab === 'ops' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {/* Chores */}
              <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-5">
                <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  Chores Schedule
                </h3>
                <div className="space-y-2.5">
                  {chores.map((c) => (
                    <div
                      key={c.chore_id}
                      className="flex items-center justify-between rounded-2xl border border-white/10 bg-black/25 px-4 py-3"
                    >
                      <div>
                        <p className="text-sm font-medium text-white">{c.chore_name}</p>
                        <p className="text-xs text-zinc-400">
                          Every {c.period_days}d · Next:{' '}
                          <span className="font-mono-num">
                            {c.next_estimated_execution_time?.slice(0, 10) || 'Today'}
                          </span>
                        </p>
                      </div>
                      <button
                        onClick={async () => {
                          await api.executeChore(c.chore_id);
                          await refreshAll();
                          showToast(`Executed ${c.chore_name}`);
                        }}
                        className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                          c.is_overdue
                            ? 'bg-rose-500 text-white'
                            : c.is_due
                              ? 'bg-amber-500 text-zinc-950'
                              : 'border border-white/15 bg-white/5 text-zinc-200 hover:bg-white/10'
                        }`}
                      >
                        Track Done
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Tasks */}
              <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-5">
                <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
                  <Cpu className="h-4 w-4 text-sky-400" />
                  Household Tasks
                </h3>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newTaskName.trim()) return;
                    await api.createEntity('tasks', { name: newTaskName.trim(), category_id: 1 });
                    setNewTaskName('');
                    await refreshAll();
                  }}
                  className="mb-3 flex gap-2"
                >
                  <input
                    type="text"
                    value={newTaskName}
                    onChange={(e) => setNewTaskName(e.target.value)}
                    placeholder="Add a new household task..."
                    className="flex-1 rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="submit"
                    className="rounded-xl bg-emerald-500 px-3 py-2 text-xs font-semibold text-zinc-950"
                  >
                    Add
                  </button>
                </form>
                <div className="space-y-2">
                  {tasks.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center justify-between rounded-2xl border border-white/10 bg-black/25 px-4 py-3"
                    >
                      <div>
                        <p className={`text-sm font-medium ${t.done ? 'line-through text-zinc-500' : 'text-white'}`}>
                          {t.name}
                        </p>
                        <p className="text-xs text-zinc-400">
                          {t.category_name || 'General'} {t.due_date ? `· Due ${t.due_date}` : ''}
                        </p>
                      </div>
                      <button
                        onClick={async () => {
                          if (t.done) await api.undoTask(t.id);
                          else await api.completeTask(t.id);
                          await refreshAll();
                        }}
                        className="rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-zinc-200 hover:bg-white/10"
                      >
                        {t.done ? 'Reopen' : 'Complete'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Batteries */}
              <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-5">
                <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
                  <BatteryCharging className="h-4 w-4 text-amber-400" />
                  Batteries & Charge Cycles
                </h3>
                <div className="space-y-2.5">
                  {batteries.map((b) => (
                    <div
                      key={b.battery_id}
                      className="flex items-center justify-between rounded-2xl border border-white/10 bg-black/25 px-4 py-3"
                    >
                      <div>
                        <p className="text-sm font-medium text-white">{b.battery_name}</p>
                        <p className="text-xs text-zinc-400">
                          {b.used_in} · Next charge:{' '}
                          <span className="font-mono-num">{b.next_estimated_charge_time?.slice(0, 10)}</span>
                        </p>
                      </div>
                      <button
                        onClick={async () => {
                          await api.chargeBattery(b.battery_id);
                          await refreshAll();
                          showToast(`Logged charge for ${b.battery_name}`);
                        }}
                        className="rounded-xl border border-amber-500/30 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/25"
                      >
                        Log Charge
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Equipment */}
              <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-5">
                <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
                  <Wrench className="h-4 w-4 text-zinc-300" />
                  Kitchen & Home Equipment
                </h3>
                <div className="space-y-2.5">
                  {equipment.map((eq) => (
                    <div key={eq.id} className="rounded-2xl border border-white/10 bg-black/25 px-4 py-3">
                      <p className="text-sm font-medium text-white">{eq.name}</p>
                      <p className="mt-0.5 text-xs text-zinc-400">{eq.description}</p>
                      {eq.instruction_manual_file_name && (
                        <span className="mt-2 inline-block rounded bg-white/5 px-2 py-0.5 font-mono-num text-[10px] text-emerald-300">
                          Manual: {eq.instruction_manual_file_name}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* JOURNAL TAB */}
          {activeTab === 'journal' && (
            <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-5">
              <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold text-white">
                <History className="h-4 w-4 text-emerald-400" />
                Grocy Stock Ledger Journal (Auditable & Undoable)
              </h3>
              <div className="space-y-2">
                {journal.map((entry) => (
                  <div
                    key={entry.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-xs ${
                      entry.undone
                        ? 'border-white/5 bg-white/[0.01] opacity-45'
                        : 'border-white/10 bg-black/25'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`rounded-lg px-2 py-0.5 font-mono-num text-[11px] font-semibold ${
                          entry.amount >= 0
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {entry.transaction_type}
                      </span>
                      <div>
                        <p className="font-medium text-white">
                          {entry.product_name} ({entry.amount > 0 ? `+${entry.amount}` : entry.amount})
                        </p>
                        <p className="font-mono-num text-[11px] text-zinc-500">
                          {entry.transaction_id} · {entry.row_created_timestamp} {entry.note ? `· ${entry.note}` : ''}
                        </p>
                      </div>
                    </div>
                    {!entry.undone ? (
                      <button
                        onClick={async () => {
                          await api.undoStockTransaction(entry.transaction_id);
                          await refreshAll();
                          showToast(`Undid ${entry.transaction_id}`);
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-zinc-200 hover:bg-white/10"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Undo
                      </button>
                    ) : (
                      <span className="font-mono-num text-[11px] text-zinc-500">Undone</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* REA SYSTEM MAP TAB */}
          {activeTab === 'rea' && <ReaSystemMapView systemMap={systemMap} />}
        </main>
      </div>

      {/* Mobile Bottom Dock + Floating Whisper Mic */}
      <nav className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t border-white/10 bg-[#0b110e]/95 px-2 py-2 backdrop-blur-xl md:hidden">
        <button
          onClick={() => setActiveTab('overview')}
          className={`flex flex-col items-center gap-1 px-2 py-1 text-[10px] ${
            activeTab === 'overview' ? 'text-emerald-400' : 'text-zinc-400'
          }`}
        >
          <LayoutDashboard className="h-4 w-4" />
          Home
        </button>
        <button
          onClick={() => setActiveTab('pantry')}
          className={`flex flex-col items-center gap-1 px-2 py-1 text-[10px] ${
            activeTab === 'pantry' ? 'text-emerald-400' : 'text-zinc-400'
          }`}
        >
          <Package className="h-4 w-4" />
          Pantry
        </button>

        <button
          onClick={() => setVoiceOpen(true)}
          className="-mt-6 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500 text-zinc-950 shadow-xl shadow-emerald-500/35"
          aria-label="Whisper Voice Command"
        >
          <Mic className="h-6 w-6" />
        </button>

        <button
          onClick={() => setActiveTab('shopping')}
          className={`flex flex-col items-center gap-1 px-2 py-1 text-[10px] ${
            activeTab === 'shopping' ? 'text-emerald-400' : 'text-zinc-400'
          }`}
        >
          <ShoppingCart className="h-4 w-4" />
          Shop
        </button>
        <button
          onClick={() => setActiveTab('rea')}
          className={`flex flex-col items-center gap-1 px-2 py-1 text-[10px] ${
            activeTab === 'rea' ? 'text-emerald-400' : 'text-zinc-400'
          }`}
        >
          <Sparkles className="h-4 w-4" />
          REA
        </button>
      </nav>

      {/* Modals & Drawers */}
      <WhisperVoiceModal
        open={voiceOpen}
        onClose={() => setVoiceOpen(false)}
        onActionSuccess={refreshAll}
        whisperStatus={whisperStatus}
      />

      <BarcodeModal
        open={barcodeOpen}
        onClose={() => setBarcodeOpen(false)}
        onUpdated={async (msg) => {
          await refreshAll();
          showToast(msg);
        }}
      />

      <ProductDetailDrawer
        productId={selectedProductId}
        locations={locations}
        onClose={() => setSelectedProductId(null)}
        onChanged={async (msg, txId) => {
          await refreshAll();
          showToast(msg, txId);
        }}
      />

      <QuickAddModal
        open={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
        products={products}
        locations={locations}
        units={units}
        groups={groups}
        onSaved={async (msg) => {
          await refreshAll();
          showToast(msg);
        }}
      />

      {/* Backend URL Modal */}
      {serverModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl border border-white/15 bg-[#0d1411] p-6 shadow-2xl">
            <h3 className="text-base font-semibold text-white">Connect Render Backend API</h3>
            <p className="mt-1 text-xs text-zinc-400">
              Enter your deployed Render URL (e.g. <code className="text-emerald-300">https://grocy-studio-backend.onrender.com</code>) or leave blank for local dev proxy.
            </p>
            <form
              className="mt-4 space-y-3"
              onSubmit={async (e) => {
                e.preventDefault();
                const cleaned = serverUrlInput.trim().replace(/\/+$/, '');
                api.setBaseUrl(cleaned);
                if (typeof window !== 'undefined') {
                  if (cleaned) window.localStorage.setItem('grocy_studio_api_url', cleaned);
                  else window.localStorage.removeItem('grocy_studio_api_url');
                }
                setServerModalOpen(false);
                await refreshAll();
              }}
            >
              <input
                type="url"
                value={serverUrlInput}
                onChange={(e) => setServerUrlInput(e.target.value)}
                placeholder="https://grocy-studio-backend.onrender.com"
                className="w-full rounded-2xl border border-white/15 bg-black/40 px-4 py-2.5 font-mono-num text-xs text-white"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setServerModalOpen(false)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-xs text-zinc-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950"
                >
                  Save & Reconnect
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Toast Notification with Undo */}
      {toast && (
        <div className="fixed bottom-20 right-4 z-50 flex items-center gap-3 rounded-2xl border border-emerald-500/35 bg-[#101915] px-4 py-3 text-xs text-white shadow-2xl md:bottom-6">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          <span>{toast.message}</span>
          {toast.txId && (
            <button
              onClick={async () => {
                await api.undoStockTransaction(toast.txId!);
                setToast(null);
                await refreshAll();
                showToast('Transaction undone');
              }}
              className="rounded-lg bg-white/10 px-2 py-1 font-semibold text-emerald-300 hover:bg-white/20"
            >
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default App;

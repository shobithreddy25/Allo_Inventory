'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Navbar } from '@/components/Navbar';
import { 
  Package, 
  MapPin, 
  Terminal as TermIcon, 
  Sparkles, 
  RefreshCw, 
  Lock, 
  AlertCircle,
  HelpCircle,
  CheckCircle2,
  Database,
  ShieldAlert,
  Sliders,
  Compass
} from 'lucide-react';

interface WarehouseStock {
  warehouseId: string;
  warehouseName: string;
  location: string;
  total: number;
  reserved: number;
  available: number;
}

interface Product {
  id: string;
  name: string;
  description: string;
  stocks: WarehouseStock[];
}

export default function Home() {
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Tracks selected warehouse for each product (productId -> warehouseId)
  const [selectedWarehouse, setSelectedWarehouse] = useState<Record<string, string>>({});
  
  // Tracks selected quantity for each product (productId -> quantity)
  const [selectedQty, setSelectedQty] = useState<Record<string, number>>({});
  
  // Tracks reservation action loading state per product
  const [reservingId, setReservingId] = useState<string | null>(null);
  
  // Custom toast notification system state
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  // Live Terminal Log System
  const [terminalLogs, setTerminalLogs] = useState<string[]>([
    `[${new Date().toLocaleTimeString()}] SYS_INIT :: Concurrency Guard online.`,
    `[${new Date().toLocaleTimeString()}] MUTEX_ENGINE :: Redis SETNX distributed lock active.`,
    `[${new Date().toLocaleTimeString()}] DB_GATE :: PostgreSQL SELECT FOR UPDATE isolation active.`,
  ]);
  const terminalEndRef = useRef<HTMLDivElement>(null);

  const addLog = (message: string) => {
    setTerminalLogs((prev) => [...prev, `[${new Date().toLocaleTimeString()}] ${message}`].slice(-40));
  };

  useEffect(() => {
    if (terminalEndRef.current) {
      terminalEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [terminalLogs]);

  const fetchProducts = async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    else setRefreshing(true);
    
    setError(null);
    try {
      addLog('NET_REQUEST :: Fetching active SKUs and warehouse balances...');
      const res = await fetch('/api/products');
      if (!res.ok) {
        throw new Error(`Failed to fetch inventory (HTTP ${res.status})`);
      }
      const data = await res.json();
      setProducts(data);
      addLog(`NET_RESPONSE :: Loaded ${data.length} unique SKUs successfully.`);
      
      // Auto-select first warehouse and set default quantity to 1
      const initialWarehouse: Record<string, string> = {};
      const initialQty: Record<string, number> = {};
      
      data.forEach((p: Product) => {
        if (p.stocks.length > 0) {
          initialWarehouse[p.id] = p.stocks[0].warehouseId;
          initialQty[p.id] = 1;
        }
      });
      
      setSelectedWarehouse((prev) => ({ ...initialWarehouse, ...prev }));
      setSelectedQty((prev) => ({ ...initialQty, ...prev }));
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Unable to connect to the database.');
      addLog(`❌ ERROR :: Database sync failure: ${err.message}`);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchProducts();
  }, []);

  const triggerToast = (message: string, type: 'success' | 'error') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 5000);
  };

  const handleReserve = async (productId: string) => {
    const whId = selectedWarehouse[productId];
    const qty = selectedQty[productId] || 1;
    const prodName = products.find(p => p.id === productId)?.name || 'SKU';
    const whName = products.find(p => p.id === productId)?.stocks.find(s => s.warehouseId === whId)?.warehouseName || 'Warehouse';

    if (!whId) {
      triggerToast('Please select a warehouse.', 'error');
      return;
    }

    setReservingId(productId);
    const idempotencyKey = `idemp_${productId}_${whId}_${Date.now()}`;
    addLog(`MUTEX_ACQUIRE :: Requesting lock on "${prodName}" at "${whName}"...`);

    try {
      const res = await fetch('/api/reservations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          productId,
          warehouseId: whId,
          units: qty,
        }),
      });

      const data = await res.json();

      if (res.status === 201) {
        addLog(`✅ LOCK_SUCCESS :: Secured 10-minute hold for ${qty} units of "${prodName}".`);
        triggerToast('Hold secured! Opening Checkout Vault...', 'success');
        setTimeout(() => {
          router.push(`/reservations/${data.reservation.id}`);
        }, 1000);
      } else if (res.status === 409) {
        addLog(`❌ LOCK_CONFLICT (409) :: Race condition detected or insufficient stock at "${whName}".`);
        triggerToast(data.error || 'Conflict: Out of stock or system busy.', 'error');
        fetchProducts(true); // Quietly refresh stock levels
      } else {
        addLog(`⚠️ LOCK_FAILED (${res.status}) :: ${data.error || 'Unknown error'}`);
        triggerToast(data.error || 'Failed to create reservation.', 'error');
      }
    } catch (err: any) {
      console.error(err);
      addLog(`❌ NETWORK_ERROR :: Failed to dispatch hold request.`);
      triggerToast('Network error occurred.', 'error');
    } finally {
      setReservingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#07070a] text-zinc-100 flex flex-col font-sans select-none overflow-x-hidden">
      <Navbar />

      {/* Radial glows for cyber operations command center atmosphere */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div className="absolute -top-[30%] left-[10%] h-[70%] w-[50%] rounded-full bg-cyan-500/10 blur-[130px] animate-pulse-slow" />
        <div className="absolute bottom-[10%] right-[5%] h-[60%] w-[40%] rounded-full bg-indigo-500/5 blur-[120px]" />
      </div>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 z-10 flex flex-col gap-8 pb-32">
        
        {/* Toast Alert */}
        {toast && (
          <div className={`fixed bottom-24 right-6 z-50 flex items-center gap-2.5 rounded-xl px-5 py-4 shadow-xl border backdrop-blur-md transition-all duration-300 transform translate-y-0 scale-100 ${
            toast.type === 'success' 
              ? 'bg-emerald-950/90 border-emerald-500/30 text-emerald-300 shadow-emerald-500/10' 
              : 'bg-rose-950/90 border-rose-500/30 text-rose-300 shadow-rose-500/10'
          }`}>
            {toast.type === 'success' ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="h-5 w-5 text-rose-400 shrink-0" />
            )}
            <span className="text-sm font-bold tracking-wide">{toast.message}</span>
          </div>
        )}

        {/* HUD Navigation Control Deck */}
        <div className="glass-panel border-white/5 bg-zinc-950/45 rounded-3xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative overflow-hidden">
          <div className="absolute -right-32 -bottom-32 h-64 w-64 rounded-full bg-cyan-500/5 blur-3xl pointer-events-none" />
          
          <div>
            <div className="flex items-center gap-2 text-cyan-400 text-[10px] font-extrabold tracking-widest uppercase mb-1.5">
              <Sparkles className="h-4 w-4 text-cyan-400" />
              SYSTEM HUD :: MULTI-WAREHOUSE OPS CENTER
            </div>
            <h1 className="text-3xl font-black tracking-tight text-white uppercase bg-gradient-to-r from-white via-zinc-200 to-zinc-500 bg-clip-text text-transparent">
              Inventory Control Deck
            </h1>
            <p className="text-zinc-500 text-xs mt-1 max-w-xl">
              Real-time checkout hold coordinator. Uses pg transaction pooler & Redis Mutex locking keys to guarantee serializable order fulfillments.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 shrink-0">
            {/* Connection coordinates */}
            <div className="flex items-center gap-2 rounded-xl bg-white/[0.02] border border-white/5 px-4 h-11 text-[11px] font-mono text-zinc-400">
              <Compass className="h-4 w-4 text-purple-400 animate-spin" style={{ animationDuration: '15s' }} />
              LOC: <span className="text-purple-300">aws-ap-southeast-2 (Sydney)</span>
            </div>

            <button
              onClick={() => fetchProducts(true)}
              disabled={refreshing || loading}
              className="flex items-center gap-2.5 h-11 px-5 rounded-xl border border-cyan-500/20 bg-cyan-500/5 hover:bg-cyan-500/10 transition-all text-xs font-extrabold text-cyan-400 tracking-wider uppercase disabled:opacity-50 active:scale-95 cursor-pointer shadow-sm shadow-cyan-500/5"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Query Matrix
            </button>
          </div>
        </div>

        {/* Global Dashboard Metrics */}
        {!loading && !error && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="glass-panel border-white/5 bg-zinc-950/20 rounded-2xl p-5 flex items-center justify-between shadow-md relative overflow-hidden group">
              <div className="absolute top-0 left-0 w-1 h-full bg-cyan-500 group-hover:h-1/2 transition-all duration-300" />
              <div>
                <span className="text-zinc-500 text-[10px] font-bold uppercase tracking-wider block">MUTEX LATENCY LOCK</span>
                <h3 className="text-lg font-bold text-white mt-1">0.02ms</h3>
                <span className="text-[10px] text-zinc-600 font-mono mt-0.5 block">REDIS SETNX KEYS</span>
              </div>
              <div className="p-3 rounded-xl bg-cyan-500/5 border border-cyan-500/10 text-cyan-400">
                <Lock className="h-5 w-5" />
              </div>
            </div>

            <div className="glass-panel border-white/5 bg-zinc-950/20 rounded-2xl p-5 flex items-center justify-between shadow-md relative overflow-hidden group">
              <div className="absolute top-0 left-0 w-1 h-full bg-purple-500 group-hover:h-1/2 transition-all duration-300" />
              <div>
                <span className="text-zinc-500 text-[10px] font-bold uppercase tracking-wider block">ISOLATION BARRIER</span>
                <h3 className="text-lg font-bold text-white mt-1">FOR UPDATE</h3>
                <span className="text-[10px] text-zinc-600 font-mono mt-0.5 block">POSTGRES ROW MUTATION</span>
              </div>
              <div className="p-3 rounded-xl bg-purple-500/5 border border-purple-500/10 text-purple-400">
                <Database className="h-5 w-5" />
              </div>
            </div>

            <div className="glass-panel border-white/5 bg-zinc-950/20 rounded-2xl p-5 flex items-center justify-between shadow-md relative overflow-hidden group">
              <div className="absolute top-0 left-0 w-1 h-full bg-amber-500 group-hover:h-1/2 transition-all duration-300" />
              <div>
                <span className="text-zinc-500 text-[10px] font-bold uppercase tracking-wider block">IDEMPOTENCY TTL</span>
                <h3 className="text-lg font-bold text-white mt-1">86,400s</h3>
                <span className="text-[10px] text-zinc-600 font-mono mt-0.5 block">24H DEDUPLICATOR</span>
              </div>
              <div className="p-3 rounded-xl bg-amber-500/5 border border-amber-500/10 text-amber-400">
                <Sliders className="h-5 w-5" />
              </div>
            </div>

            <div className="glass-panel border-white/5 bg-zinc-950/20 rounded-2xl p-5 flex items-center justify-between shadow-md relative overflow-hidden group">
              <div className="absolute top-0 left-0 w-1 h-full bg-emerald-500 group-hover:h-1/2 transition-all duration-300" />
              <div>
                <span className="text-zinc-500 text-[10px] font-bold uppercase tracking-wider block">SYSTEM STATUS</span>
                <h3 className="text-lg font-extrabold text-emerald-400 mt-1 flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                  ONLINE
                </h3>
                <span className="text-[10px] text-zinc-600 font-mono mt-0.5 block">ALL ENGINES ENGAGED</span>
              </div>
              <div className="p-3 rounded-xl bg-emerald-500/5 border border-emerald-500/10 text-emerald-400">
                <CheckCircle2 className="h-5 w-5" />
              </div>
            </div>
          </div>
        )}

        {/* Loading Spinner */}
        {loading && (
          <div className="flex flex-col items-center justify-center py-24 gap-4">
            <div className="relative h-10 w-10 rounded-full border-t-2 border-r-2 border-cyan-400 animate-spin" />
            <span className="text-zinc-500 text-xs font-bold tracking-widest uppercase">Decrypted storage slots...</span>
          </div>
        )}

        {/* Database Connection Error View */}
        {error && (
          <div className="glass-panel border-rose-500/20 bg-rose-950/5 rounded-2xl p-8 max-w-xl mx-auto flex flex-col items-center text-center shadow-lg">
            <ShieldAlert className="h-12 w-12 text-rose-500 mb-4" />
            <h3 className="text-lg font-bold text-white uppercase tracking-wide">POSTGRES ENGINE OFFLINE</h3>
            <p className="text-zinc-500 text-xs mt-2 leading-relaxed">
              Prisma client is failing to establish connection with the Supabase PostgreSQL cluster. 
            </p>
            <div className="mt-6 flex flex-col w-full text-left bg-black/60 rounded-xl p-4 border border-white/5 font-mono text-[11px] text-zinc-400 gap-1.5">
              <span className="text-zinc-500">// Diagnostic stream:</span>
              <span className="text-rose-400">{error}</span>
            </div>
            <button
              onClick={() => fetchProducts()}
              className="mt-6 h-11 px-6 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 text-xs font-bold tracking-wider uppercase transition-all"
            >
              Force Sync Cluster
            </button>
          </div>
        )}

        {/* Products High-Tech Shelf */}
        {!loading && !error && products.length > 0 && (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-8">
            {products.map((product) => {
              const currentWhId = selectedWarehouse[product.id] || '';
              const currentStock = product.stocks.find(s => s.warehouseId === currentWhId);
              const available = currentStock ? currentStock.available : 0;
              const qty = selectedQty[product.id] || 1;

              // Mock lat/lon based on warehouse names to add highly custom tech details!
              const getCoordinates = (name: string) => {
                if (name.includes('Silicon')) return 'N 37° 19\' / W 121° 53\'';
                if (name.includes('East')) return 'N 40° 43\' / W 74° 10\'';
                return 'N 51° 55\' / E 4° 29\'';
              };

              return (
                <div 
                  key={product.id} 
                  className="glass-panel border-white/5 bg-zinc-950/15 rounded-3xl flex flex-col justify-between overflow-hidden shadow-lg transition-all duration-300 hover:border-cyan-500/30 group"
                >
                  <div className="p-6">
                    {/* Header */}
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="flex h-1.5 w-1.5 rounded-full bg-cyan-400" />
                          <span className="text-[10px] font-mono text-zinc-500 tracking-wider">SKU REF: {product.id.slice(-8).toUpperCase()}</span>
                        </div>
                        <h2 className="text-xl font-black text-white tracking-wide mt-1 uppercase group-hover:text-cyan-400 transition-colors">
                          {product.name}
                        </h2>
                        <p className="text-zinc-500 text-xs mt-2 leading-relaxed min-h-[36px]">
                          {product.description || 'Raw warehouse inventory stock.'}
                        </p>
                      </div>
                    </div>

                    {/* High-Tech Terminal Warehouse Selectors */}
                    <div className="mt-6 border-t border-white/5 pt-5">
                      <label className="text-zinc-500 text-[9px] font-extrabold uppercase tracking-widest block mb-2.5">
                        [ SELECT ROUTING WAREHOUSE TERMINAL ]
                      </label>
                      <div className="grid grid-cols-3 gap-3">
                        {product.stocks.map((stock) => (
                          <button
                            key={stock.warehouseId}
                            onClick={() => {
                              setSelectedWarehouse(prev => ({ ...prev, [product.id]: stock.warehouseId }));
                              setSelectedQty(prev => ({ ...prev, [product.id]: 1 }));
                              addLog(`USER_ACTION :: Changed dispatch node to "${stock.warehouseName}" for SKU "${product.name.slice(0, 15)}...".`);
                            }}
                            className={`flex flex-col p-3 rounded-2xl border text-left transition-all cursor-pointer relative overflow-hidden ${
                              currentWhId === stock.warehouseId
                                ? 'bg-cyan-500/5 border-cyan-500/40 text-cyan-300'
                                : 'bg-white/[0.01] border-white/5 text-zinc-500 hover:bg-white/[0.03]'
                            }`}
                          >
                            <span className="text-[10px] font-black tracking-wide truncate">
                              {stock.warehouseName.split(' ')[0].toUpperCase()}
                            </span>
                            <span className="text-[9px] text-zinc-500 font-mono mt-1 font-semibold truncate">
                              {getCoordinates(stock.warehouseName)}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Stock Metrics Command Panel */}
                    {currentStock && (
                      <div className="mt-6 border-t border-white/5 pt-5">
                        <div className="grid grid-cols-3 gap-4 text-center">
                          <div className="bg-zinc-950/40 rounded-xl p-3 border border-white/5 text-left font-mono">
                            <span className="text-[9px] font-extrabold text-zinc-500 uppercase tracking-widest block">CAPACITY</span>
                            <span className="text-base font-black text-zinc-300 block mt-1">{currentStock.total} u</span>
                          </div>
                          
                          <div className="bg-zinc-950/40 rounded-xl p-3 border border-white/5 text-left font-mono">
                            <span className="text-[9px] font-extrabold text-zinc-500 uppercase tracking-widest block">MUTEX HELD</span>
                            <span className="text-base font-black text-purple-400 block mt-1">{currentStock.reserved} u</span>
                          </div>

                          <div className={`rounded-xl p-3 border text-left font-mono ${
                            available > 0 
                              ? 'bg-cyan-500/5 border-cyan-500/20' 
                              : 'bg-rose-500/5 border-rose-500/20'
                          }`}>
                            <span className="text-[9px] font-extrabold text-zinc-500 uppercase tracking-widest block">AVAILABLE</span>
                            <span className={`text-base font-black block mt-1 ${
                              available > 0 ? 'text-cyan-400' : 'text-rose-400'
                            }`}>
                              {available} u
                            </span>
                          </div>
                        </div>

                        {/* Interactive HUD Stock Meter */}
                        <div className="mt-4">
                          <div className="flex items-center justify-between text-[9px] font-mono text-zinc-500 mb-1.5">
                            <span>CAPACITY UTILIZATION METER</span>
                            <span>{Math.round(((currentStock.total - available) / currentStock.total) * 100)}% HELD</span>
                          </div>
                          <div className="w-full h-2 bg-zinc-950 border border-white/5 rounded-full overflow-hidden flex">
                            <div 
                              style={{ width: `${Math.min(100, (available / currentStock.total) * 100)}%` }} 
                              className="bg-cyan-500 h-full rounded-full transition-all duration-300"
                            />
                            <div 
                              style={{ width: `${Math.min(100, (currentStock.reserved / currentStock.total) * 100)}%` }} 
                              className="bg-purple-600 h-full transition-all duration-300"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Actions Deck */}
                  <div className="border-t border-white/5 bg-zinc-950/25 p-5 flex items-center justify-between gap-4">
                    {/* Quantity selectors with high-tech styles */}
                    <div className="flex items-center gap-1 bg-zinc-900 border border-white/5 p-1 rounded-xl font-mono shrink-0">
                      <button
                        onClick={() => {
                          const newQty = Math.max(1, qty - 1);
                          setSelectedQty(prev => ({ ...prev, [product.id]: newQty }));
                          addLog(`USER_ACTION :: Decremented units target to ${newQty} for "${product.name.slice(0, 10)}..."`);
                        }}
                        disabled={available === 0 || qty <= 1}
                        className="w-8 h-8 rounded-lg text-xs font-bold text-zinc-500 hover:text-white hover:bg-white/[0.02] disabled:opacity-20 cursor-pointer transition-all"
                      >
                        -
                      </button>
                      <span className="w-8 text-center text-xs font-black text-white">
                        {available === 0 ? 0 : qty}
                      </span>
                      <button
                        onClick={() => {
                          const newQty = Math.min(available, qty + 1);
                          setSelectedQty(prev => ({ ...prev, [product.id]: newQty }));
                          addLog(`USER_ACTION :: Incremented units target to ${newQty} for "${product.name.slice(0, 10)}..."`);
                        }}
                        disabled={available === 0 || qty >= available}
                        className="w-8 h-8 rounded-lg text-xs font-bold text-zinc-500 hover:text-white hover:bg-white/[0.02] disabled:opacity-20 cursor-pointer transition-all"
                      >
                        +
                      </button>
                    </div>

                    {/* Reserve CTA */}
                    <button
                      onClick={() => handleReserve(product.id)}
                      disabled={available === 0 || reservingId !== null}
                      className={`flex-1 h-11 rounded-xl font-extrabold text-xs tracking-widest uppercase transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer border ${
                        available > 0 
                          ? 'bg-cyan-500/10 hover:bg-cyan-500/20 border-cyan-500/30 text-cyan-300 shadow-cyan-500/5 active:scale-[0.98]' 
                          : 'bg-zinc-900 border-white/5 text-zinc-600 cursor-not-allowed'
                      }`}
                    >
                      {reservingId === product.id ? (
                        <>
                          <div className="w-3.5 h-3.5 rounded-full border border-cyan-400/20 border-t-cyan-400 animate-spin" />
                          LOCKING MUTEX...
                        </>
                      ) : available > 0 ? (
                        <>
                          <Lock className="h-3.5 w-3.5" />
                          Secure Lock & Route
                        </>
                      ) : (
                        'SOLD OUT'
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Live HUD Terminal Console Log (100% Unique to this app) */}
        {!loading && !error && (
          <div className="glass-panel border-white/5 bg-black/90 rounded-2xl overflow-hidden shadow-2xl relative">
            <div className="bg-zinc-950 px-5 py-3 border-b border-white/5 flex items-center justify-between">
              <div className="flex items-center gap-2 text-zinc-400 font-mono text-[10px] font-bold tracking-wider">
                <TermIcon className="h-4 w-4 text-cyan-400 animate-pulse" />
                SYSTEM OPS CONSOLE STREAM
              </div>
              <div className="flex gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500/40" />
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500/40" />
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/40" />
              </div>
            </div>
            <div className="p-4 font-mono text-[10px] text-zinc-400 leading-relaxed max-h-[160px] overflow-y-auto space-y-1">
              {terminalLogs.map((log, index) => (
                <div key={index} className="flex gap-2">
                  <span className="text-zinc-600 select-none shrink-0">&gt;</span>
                  <span className={`${
                    log.includes('✅') ? 'text-emerald-400 font-bold' : 
                    log.includes('❌') ? 'text-rose-400 font-bold' : 
                    log.includes('USER_ACTION') ? 'text-cyan-300' : 'text-zinc-400'
                  }`}>{log}</span>
                </div>
              ))}
              <div ref={terminalEndRef} />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

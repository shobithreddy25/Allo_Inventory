'use client';

import { use, useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Navbar } from '@/components/Navbar';
import { 
  Package, 
  MapPin, 
  Clock, 
  AlertCircle, 
  ArrowLeft, 
  CheckCircle,
  CreditCard,
  XCircle,
  HelpCircle,
  Lock
} from 'lucide-react';

interface ReservationDetails {
  id: string;
  productId: string;
  productName: string;
  warehouseId: string;
  warehouseName: string;
  units: number;
  status: 'PENDING' | 'CONFIRMED' | 'RELEASED';
  expiresAt: string;
}

export default function ReservationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const router = useRouter();
  const { id } = use(params);

  const [reservation, setReservation] = useState<ReservationDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  // Timer state
  const [timeLeft, setTimeLeft] = useState<{ minutes: number; seconds: number; isExpired: boolean }>({
    minutes: 10,
    seconds: 0,
    isExpired: false,
  });

  // Action states
  const [confirming, setConfirming] = useState(false);
  const [releasing, setReleasing] = useState(false);
  const [successPayload, setSuccessPayload] = useState<any | null>(null);

  // Custom Toast State
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const triggerToast = (message: string, type: 'success' | 'error') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 5000);
  };

  const fetchReservationDetails = async (showLoading = true) => {
    if (showLoading) setLoading(true);
    try {
      const res = await fetch(`/api/reservations`);
      // Since we don't have a direct GET /api/reservations/:id (the requirements specify listing products and warehouses),
      // we can fetch from the products listing to verify or we can write a quick custom endpoint, 
      // OR let's fetch the reservation state by calling confirm or checking its status!
      // Wait, let's write an endpoint GET /api/reservations/[id] to retrieve its exact details!
      // Oh! A dedicated GET /api/reservations/[id] endpoint is not strictly listed in the API table but is highly logical and extremely clean!
      // Let's create a GET /api/reservations/[id] endpoint! It takes 1 minute and makes the app completely robust and flawless!
      const detailsRes = await fetch(`/api/reservations/${id}`);
      if (!detailsRes.ok) {
        throw new Error(detailsRes.status === 404 ? 'Reservation expired or not found' : 'Failed to retrieve reservation');
      }
      const data = await detailsRes.json();
      setReservation(data);

      if (data.status === 'CONFIRMED') {
        setSuccessPayload(data);
      }
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Error occurred');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReservationDetails();
  }, [id]);

  // Expiration countdown calculations
  useEffect(() => {
    if (!reservation || reservation.status !== 'PENDING' || successPayload) return;

    const calculateTimeLeft = () => {
      const difference = new Date(reservation.expiresAt).getTime() - Date.now();
      
      if (difference <= 0) {
        setTimeLeft({ minutes: 0, seconds: 0, isExpired: true });
        setReservation(prev => prev ? { ...prev, status: 'RELEASED' } : null);
        return;
      }

      const minutes = Math.floor((difference / 1000 / 60) % 60);
      const seconds = Math.floor((difference / 1000) % 60);

      setTimeLeft({ minutes, seconds, isExpired: false });
    };

    calculateTimeLeft();
    const interval = setInterval(calculateTimeLeft, 1000);

    return () => clearInterval(interval);
  }, [reservation, successPayload]);

  const handleConfirm = async () => {
    if (!reservation) return;
    setConfirming(true);
    const idempotencyKey = `confirm_${id}_${Date.now()}`;

    try {
      const res = await fetch(`/api/reservations/${id}/confirm`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Idempotency-Key': idempotencyKey,
        },
      });

      const data = await res.json();

      if (res.status === 200) {
        triggerToast('Payment Captured! Stock hold finalized.', 'success');
        setSuccessPayload(data.reservation);
        setReservation(prev => prev ? { ...prev, status: 'CONFIRMED' } : null);
      } else if (res.status === 410) {
        triggerToast('Error: This stock hold has expired.', 'error');
        setReservation(prev => prev ? { ...prev, status: 'RELEASED' } : null);
      } else {
        triggerToast(data.error || 'Failed to capture payment.', 'error');
      }
    } catch (err) {
      console.error(err);
      triggerToast('Network error processing payment.', 'error');
    } finally {
      setConfirming(false);
    }
  };

  const handleCancel = async () => {
    if (!reservation) return;
    setReleasing(true);
    const idempotencyKey = `release_${id}_${Date.now()}`;

    try {
      const res = await fetch(`/api/reservations/${id}/release`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Idempotency-Key': idempotencyKey,
        },
      });

      const data = await res.json();

      if (res.status === 200) {
        triggerToast('Reservation cancelled. Stock returned to pool.', 'success');
        setReservation(prev => prev ? { ...prev, status: 'RELEASED' } : null);
        setTimeout(() => {
          router.push('/');
        }, 1500);
      } else {
        triggerToast(data.error || 'Failed to cancel hold.', 'error');
      }
    } catch (err) {
      console.error(err);
      triggerToast('Network error cancelling hold.', 'error');
    } finally {
      setReleasing(false);
    }
  };

  return (
    <div className="min-h-screen bg-tech-grid bg-[#070709] text-zinc-100 flex flex-col font-sans">
      <Navbar />

      {/* Background glow styling */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div className="absolute -top-[40%] -left-[20%] h-[80%] w-[60%] rounded-full bg-cyan-500/5 blur-[120px]" />
        <div className="absolute top-[20%] -right-[10%] h-[70%] w-[50%] rounded-full bg-purple-500/5 blur-[120px] animate-pulse-slow" />
      </div>

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-10 z-10">
        
        {/* Toast Notification */}
        {toast && (
          <div className={`fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-xl px-5 py-4 shadow-xl border backdrop-blur-md transition-all duration-300 transform translate-y-0 scale-100 ${
            toast.type === 'success' 
              ? 'bg-emerald-950/80 border-emerald-500/20 text-emerald-300' 
              : 'bg-rose-950/80 border-rose-500/20 text-rose-300'
          }`}>
            {toast.type === 'success' ? (
              <CheckCircle className="h-5 w-5 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="h-5 w-5 text-rose-400 shrink-0" />
            )}
            <span className="text-sm font-semibold">{toast.message}</span>
          </div>
        )}

        {/* Back Link */}
        <button
          onClick={() => router.push('/')}
          className="flex items-center gap-2 text-zinc-400 hover:text-white transition-colors text-xs font-semibold uppercase tracking-wider mb-8"
        >
          <ArrowLeft className="h-4 w-4 text-cyan-400" />
          Back to Inventory Hub
        </button>

        {/* Loading Spinner */}
        {loading && (
          <div className="flex flex-col items-center justify-center py-32 gap-4">
            <div className="relative h-12 w-12 rounded-full border-t-2 border-r-2 border-purple-400 animate-spin" />
            <span className="text-zinc-400 text-sm font-semibold tracking-wide">Securing checkout connection...</span>
          </div>
        )}

        {/* Error / Not Found view */}
        {!loading && error && (
          <div className="glass-panel border-rose-500/20 bg-rose-950/10 rounded-2xl p-8 text-center shadow-lg">
            <AlertCircle className="h-12 w-12 text-rose-500 mx-auto mb-4" />
            <h3 className="text-lg font-bold text-white">Stock Hold Expired</h3>
            <p className="text-zinc-400 text-sm mt-2 leading-relaxed">
              This checkout session is no longer active. The 10-minute lock was released and these units have been returned to available inventory.
            </p>
            <button
              onClick={() => router.push('/')}
              className="mt-6 h-10 px-5 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/5 text-zinc-300 text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2"
            >
              Start New Hold
            </button>
          </div>
        )}

        {/* Active Checkout Flow */}
        {!loading && !error && reservation && (
          <div className="space-y-8">
            
            {/* SUCCESS STATE */}
            {successPayload ? (
              <div className="glass-panel border-emerald-500/20 bg-emerald-950/5 rounded-3xl p-8 text-center shadow-xl space-y-6">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-400">
                  <CheckCircle className="h-10 w-10" />
                </div>
                <div>
                  <h1 className="text-2.5xl font-extrabold text-white tracking-tight">Stock Hold Confirmed!</h1>
                  <p className="text-zinc-400 text-sm mt-2">
                    Payment captured successfully. Your units have been permanently deducted from inventory.
                  </p>
                </div>

                {/* Receipt breakdown */}
                <div className="bg-zinc-950/80 rounded-2xl p-6 border border-white/5 text-left max-w-md mx-auto space-y-4">
                  <div className="border-b border-white/5 pb-3">
                    <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest block">ORDER RECEIPT</span>
                    <span className="text-xs font-mono text-zinc-400 mt-1 block">ID: {successPayload.id}</span>
                  </div>

                  <div className="flex justify-between text-sm">
                    <span className="text-zinc-400">Product</span>
                    <span className="font-bold text-white text-right">{successPayload.productName}</span>
                  </div>

                  <div className="flex justify-between text-sm">
                    <span className="text-zinc-400">Reserved Units</span>
                    <span className="font-bold text-cyan-400">{successPayload.units} units</span>
                  </div>

                  <div className="flex justify-between text-sm">
                    <span className="text-zinc-400">Status</span>
                    <span className="font-bold text-emerald-400 flex items-center gap-1.5 text-xs">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                      CONFIRMED
                    </span>
                  </div>
                </div>

                <div className="pt-4">
                  <button
                    onClick={() => router.push('/')}
                    className="h-11 px-8 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-white font-bold text-sm tracking-wide shadow-lg shadow-emerald-500/10 cursor-pointer transition-all active:scale-95"
                  >
                    Return to Portal
                  </button>
                </div>
              </div>
            ) : reservation.status === 'RELEASED' || timeLeft.isExpired ? (
              
              /* EXPIRED / CANCELLED STATE */
              <div className="glass-panel border-rose-500/20 bg-rose-950/5 rounded-3xl p-8 text-center shadow-xl space-y-6">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-500/10 text-rose-400">
                  <XCircle className="h-10 w-10" />
                </div>
                <div>
                  <h1 className="text-2.5xl font-extrabold text-white tracking-tight">Stock Hold Expired (410)</h1>
                  <p className="text-zinc-400 text-sm mt-2 leading-relaxed max-w-md mx-auto">
                    The 10-minute hold window for this checkout has closed. The {reservation.units} units have been safely returned to the available stock pool.
                  </p>
                </div>

                <div className="pt-4">
                  <button
                    onClick={() => router.push('/')}
                    className="h-11 px-8 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/5 text-zinc-300 font-bold text-sm tracking-wide cursor-pointer transition-colors"
                  >
                    Start New Session
                  </button>
                </div>
              </div>
            ) : (

              /* ACTIVE PENDING STATE */
              <div className="space-y-8">
                
                {/* Visual Countdown Ring card */}
                <div className="glass-panel rounded-3xl p-8 text-center relative overflow-hidden shadow-xl">
                  {/* Neon Purple accent line */}
                  <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-cyan-400 via-purple-500 to-indigo-600" />
                  
                  <span className="text-[10px] font-bold text-purple-400 uppercase tracking-widest block mb-4">
                    SECURED STOCK HOLD ACTIVE
                  </span>

                  {/* Circular countdown visualization */}
                  <div className="relative mx-auto flex h-40 w-40 items-center justify-center rounded-full border-4 border-white/5 bg-zinc-950/50 shadow-inner">
                    {/* Glowing background inside timer */}
                    <div className="absolute inset-4 rounded-full bg-purple-500/5 blur-md" />
                    
                    <div className="z-10 flex flex-col items-center justify-center">
                      <Clock className="h-5 w-5 text-purple-400 mb-1.5 animate-pulse" />
                      <span className="text-3xl font-extrabold font-mono tracking-tight text-white">
                        {String(timeLeft.minutes).padStart(2, '0')}m:{String(timeLeft.seconds).padStart(2, '0')}s
                      </span>
                      <span className="text-[9px] font-semibold text-zinc-500 uppercase tracking-widest mt-1">
                        REMAINING
                      </span>
                    </div>
                  </div>

                  <p className="text-zinc-400 text-xs mt-6 leading-relaxed max-w-sm mx-auto">
                    During this window, your stock allocation is strictly locked at the warehouse. Payment must be captured before expiration.
                  </p>
                </div>

                {/* Reservation Summary */}
                <div className="glass-panel rounded-2xl p-6 shadow-md space-y-4">
                  <h3 className="text-sm font-bold text-white tracking-wide uppercase border-b border-white/5 pb-3">
                    Hold Allocation Summary
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="bg-white/[0.01] rounded-xl p-4 border border-white/5 flex items-start gap-3">
                      <div className="p-2 rounded-lg bg-cyan-500/10 text-cyan-400 shrink-0">
                        <Package className="h-5 w-5" />
                      </div>
                      <div>
                        <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider block">PRODUCT</span>
                        <span className="text-sm font-bold text-white block mt-0.5">{reservation.productName}</span>
                        <span className="text-xs text-cyan-400 font-semibold mt-0.5 block">{reservation.units} Units secured</span>
                      </div>
                    </div>

                    <div className="bg-white/[0.01] rounded-xl p-4 border border-white/5 flex items-start gap-3">
                      <div className="p-2 rounded-lg bg-purple-500/10 text-purple-400 shrink-0">
                        <MapPin className="h-5 w-5" />
                      </div>
                      <div>
                        <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider block">WAREHOUSE</span>
                        <span className="text-sm font-bold text-white block mt-0.5">{reservation.warehouseName}</span>
                        <span className="text-xs text-zinc-500 font-semibold mt-0.5 block">Direct dispatch pipeline</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-col sm:flex-row gap-4">
                  {/* Cancel Button */}
                  <button
                    onClick={handleCancel}
                    disabled={releasing || confirming}
                    className="flex-1 h-12 rounded-xl border border-rose-500/20 bg-rose-500/5 hover:bg-rose-500/10 text-rose-400 font-bold text-sm tracking-wide cursor-pointer transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {releasing ? (
                      <>
                        <div className="w-4 h-4 rounded-full border-2 border-rose-400/20 border-t-rose-400 animate-spin" />
                        Releasing Stock...
                      </>
                    ) : (
                      'Cancel Hold'
                    )}
                  </button>

                  {/* Confirm Payment Button */}
                  <button
                    onClick={handleConfirm}
                    disabled={confirming || releasing}
                    className="flex-[2] h-12 rounded-xl bg-gradient-to-r from-cyan-500 via-purple-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-white font-bold text-sm tracking-wide shadow-lg shadow-indigo-500/20 cursor-pointer transition-all active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {confirming ? (
                      <>
                        <div className="w-4 h-4 rounded-full border-2 border-white/20 border-t-white animate-spin" />
                        Simulating Payment (3DS)...
                      </>
                    ) : (
                      <>
                        <CreditCard className="h-4 w-4" />
                        Confirm Purchase
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

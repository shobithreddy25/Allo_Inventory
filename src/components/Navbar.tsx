import Link from 'next/link';
import { Package, ShieldCheck, Database, Zap } from 'lucide-react';

export function Navbar() {
  return (
    <header className="sticky top-0 z-50 w-full border-b border-white/5 bg-zinc-950/80 backdrop-blur-md">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between">
          <div className="flex items-center gap-2">
            <Link href="/" className="flex items-center gap-2 transition-opacity hover:opacity-90">
              <div className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-tr from-cyan-500 to-indigo-600 shadow-lg shadow-indigo-500/20">
                <Package className="h-5 w-5 text-white" />
              </div>
              <div>
                <span className="bg-gradient-to-r from-white via-zinc-200 to-zinc-400 bg-clip-text text-lg font-bold tracking-wider text-transparent uppercase">
                  Allo
                </span>
                <span className="ml-1 text-xs font-semibold tracking-widest text-cyan-400 uppercase">
                  Vault
                </span>
              </div>
            </Link>
          </div>

          <div className="flex items-center gap-4">
            {/* Live Connection Badges */}
            <div className="hidden sm:flex items-center gap-3">
              <div className="flex items-center gap-1.5 rounded-full border border-white/5 bg-white/[0.02] px-3 h-8 text-[11px] font-semibold text-zinc-400">
                <Database className="h-3.5 w-3.5 text-zinc-500" />
                DB: <span className="text-emerald-400">Supabase</span>
              </div>
              <div className="flex items-center gap-1.5 rounded-full border border-white/5 bg-white/[0.02] px-3 h-8 text-[11px] font-semibold text-zinc-400">
                <Zap className="h-3.5 w-3.5 text-amber-500" />
                Cache: <span className="text-amber-400">Upstash Redis</span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/5 px-3.5 h-8 text-[11px] font-bold text-emerald-400 shadow-sm shadow-emerald-500/5">
              <ShieldCheck className="h-4 w-4" />
              CONCURRENCY SAFE
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}

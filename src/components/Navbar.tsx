import { Download, Film, Grid2X2, MonitorCheck, Sparkles } from 'lucide-react';
import type { BridgeHealth } from '../types/studio';

export type ActiveTab = 'studio' | 'loop-lab' | 'marketplace';

interface NavbarProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  onOpenConnect: () => void;
  bridgeHealth: BridgeHealth | null;
}

const NAV_ITEMS: Array<{ id: ActiveTab; label: string; icon: typeof Sparkles }> = [
  { id: 'studio', label: 'Studio', icon: Sparkles },
  { id: 'loop-lab', label: 'Upload Video', icon: Film },
  { id: 'marketplace', label: 'Free Wallpapers', icon: Grid2X2 },
];

export function Navbar({
  activeTab,
  onTabChange,
  onOpenConnect,
  bridgeHealth,
}: NavbarProps) {
  const isConnected = Boolean(bridgeHealth?.connected);

  return (
    <header className="sticky top-0 z-40 w-full px-3 pt-3 sm:px-6">
      <div className="glass-panel mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 rounded-2xl px-3 py-2.5 sm:px-4">
        {/* Brand */}
        <button
          type="button"
          onClick={() => onTabChange('studio')}
          className="flex items-center gap-2.5 rounded-xl px-1 py-0.5 text-left transition hover:opacity-90"
        >
          <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-gradient-to-br from-sky-400/30 to-violet-500/35 shadow-cyan-glow">
            <span className="h-3.5 w-3.5 rounded-[5px] border border-white/70 bg-sky-400/40" />
          </span>
          <span className="flex flex-col leading-none">
            <span className="font-display text-sm font-bold tracking-tight text-white sm:text-base">
              LumenWall
            </span>
            <span className="font-mono-tech text-[10px] text-emerald-300/90">
              100% Free • Windows &amp; Mac
            </span>
          </span>
        </button>

        {/* Primary CTA */}
        <button
          type="button"
          onClick={onOpenConnect}
          className={`order-2 flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold text-white transition hover:brightness-110 sm:order-3 sm:px-4 sm:py-2 ${
            isConnected
              ? 'border-emerald-400/50 bg-gradient-to-r from-emerald-500/30 to-sky-500/30 shadow-[0_0_20px_rgba(16,185,129,0.22)]'
              : 'border-sky-400/55 bg-gradient-to-r from-sky-500 to-violet-500 shadow-cyan-glow'
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              isConnected
                ? 'bg-emerald-300 shadow-[0_0_8px_#34d399]'
                : 'bg-white shadow-[0_0_6px_#ffffff]'
            }`}
          />
          {isConnected ? (
            <>
              <MonitorCheck className="h-3.5 w-3.5 shrink-0" />
              <span>Keep / Delete</span>
            </>
          ) : (
            <>
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span>Download App (Free)</span>
            </>
          )}
        </button>

        {/* Tabs */}
        <nav
          aria-label="Primary"
          className="order-3 flex w-full items-center gap-1 overflow-x-auto pb-0.5 sm:order-2 sm:w-auto sm:pb-0"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                className={`flex shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition sm:px-3 ${
                  active
                    ? 'border border-white/20 bg-white/10 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                    : 'border border-transparent text-slate-300/80 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${active ? 'text-sky-300' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}

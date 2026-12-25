import { BookOpen, MonitorPlay, Layers, Sparkles, Store } from 'lucide-react';
import type { BridgeHealth } from '../types/studio';

export type ActiveTab = 'studio' | 'loop-lab' | 'marketplace' | 'research';

interface NavbarProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  onOpenConnect: () => void;
  bridgeHealth: BridgeHealth | null;
}

const NAV_ITEMS: Array<{ id: ActiveTab; label: string; icon: typeof Sparkles }> = [
  { id: 'studio', label: 'Studio', icon: Sparkles },
  { id: 'loop-lab', label: 'Loop Lab', icon: Layers },
  { id: 'marketplace', label: 'Marketplace', icon: Store },
  { id: 'research', label: 'Research', icon: BookOpen },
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
            <span className="font-mono-tech text-[10px] text-sky-300/80">
              HD Glass Studio
            </span>
          </span>
        </button>

        {/* Primary CTA */}
        <button
          type="button"
          onClick={onOpenConnect}
          className="order-2 flex items-center gap-2 rounded-xl border border-sky-400/45 bg-gradient-to-r from-sky-500/25 via-indigo-500/25 to-violet-500/30 px-3 py-1.5 text-xs font-semibold text-white shadow-cyan-glow transition hover:border-sky-300/70 hover:brightness-110 sm:order-3 sm:px-3.5 sm:py-2 sm:text-xs"
        >
          <span
            className={`h-2 w-2 rounded-full ${
              isConnected
                ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                : 'bg-sky-300 shadow-[0_0_8px_#38bdf8]'
            }`}
          />
          <MonitorPlay className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden xs:inline sm:inline">Set as Laptop Wallpaper</span>
          <span className="xs:hidden sm:hidden">Apply</span>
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

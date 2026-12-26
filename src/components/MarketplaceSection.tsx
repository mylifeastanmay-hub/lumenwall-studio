import { useState } from 'react';
import { CheckCircle2, Download, Play, Star } from 'lucide-react';
import { MARKETPLACE_PACKS } from '../data/presets';
import type { MarketplacePack, StudioParams } from '../types/studio';

interface MarketplaceSectionProps {
  onLoadPack: (overrides: Partial<StudioParams>) => void;
  onKeepPack?: (overrides: Partial<StudioParams>) => void;
  isConnected?: boolean;
}

export function MarketplaceSection({
  onLoadPack,
  onKeepPack,
  isConnected = false,
}: MarketplaceSectionProps) {
  const [activePackId, setActivePackId] = useState<string | null>(null);

  const handleLoad = (pack: MarketplacePack) => {
    setActivePackId(pack.id);
    onLoadPack({ ...pack.presetOverrides, sourceMode: 'shader' });
  };

  return (
    <div className="space-y-6">
      <section className="space-y-4">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <span className="font-mono-tech text-[11px] uppercase tracking-wider text-emerald-300">
              100% Free Collection
            </span>
            <h2 className="font-display text-2xl font-bold text-white">
              Every Live Glassmorphism Wallpaper Is Free
            </h2>
            <p className="mt-1 text-sm text-slate-300">
              Pick any wallpaper below to preview it live or keep it directly on your Windows Desktop & Lock Screen.
            </p>
          </div>
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/10 px-3 py-1 font-mono-tech text-[11px] font-semibold text-emerald-200">
            No Login • No Fees • Eco Battery Mode
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {MARKETPLACE_PACKS.map((pack) => {
            const isLoaded = activePackId === pack.id;
            return (
              <article
                key={pack.id}
                className="glass-panel group flex flex-col overflow-hidden rounded-2xl transition hover:border-sky-400/45"
              >
                <div
                  className="relative h-32 w-full overflow-hidden"
                  style={{ background: pack.previewGradient }}
                >
                  <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_25%,rgba(255,255,255,0.22),transparent_60%)]" />
                  <div className="absolute left-3 top-3 rounded-lg border border-emerald-300/35 bg-emerald-500/25 px-2 py-0.5 font-mono-tech text-[10px] font-semibold text-emerald-100 backdrop-blur-md">
                    Free
                  </div>
                  <div className="absolute right-3 top-3 flex items-center gap-1 rounded-lg border border-white/20 bg-[#07090F]/60 px-2 py-0.5 font-mono-tech text-[10px] text-amber-300 backdrop-blur-md">
                    <Star className="h-3 w-3 fill-amber-300" />
                    {pack.rating.toFixed(1)}
                  </div>
                </div>

                <div className="flex flex-1 flex-col p-4">
                  <h3 className="font-display text-base font-semibold text-white">
                    {pack.title}
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-400">by {pack.creator}</p>
                  <p className="mt-2 flex-1 text-xs leading-relaxed text-slate-300">
                    {pack.description}
                  </p>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
                    <span className="flex items-center gap-1 font-mono-tech text-[10px] text-slate-400">
                      <Download className="h-3 w-3" />
                      {pack.downloads}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleLoad(pack)}
                        className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                          isLoaded
                            ? 'border border-sky-400/50 bg-sky-500/20 text-sky-200'
                            : 'bg-white/10 text-white hover:bg-white/20'
                        }`}
                      >
                        <Play className="h-3 w-3" />
                        {isLoaded ? 'Previewing' : 'Preview'}
                      </button>
                      {isConnected && onKeepPack && (
                        <button
                          type="button"
                          onClick={() => {
                            setActivePackId(pack.id);
                            onKeepPack({ ...pack.presetOverrides, sourceMode: 'shader' });
                          }}
                          className="flex items-center gap-1 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-bold text-[#04130D] transition hover:bg-emerald-400"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          Keep
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}

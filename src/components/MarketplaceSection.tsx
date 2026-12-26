import { useState } from 'react';
import { CheckCircle2, Play, Star } from 'lucide-react';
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
    <div className="grid grid-cols-1 gap-[19px] sm:grid-cols-2 lg:grid-cols-3">
      {MARKETPLACE_PACKS.map((pack) => {
        const isLoaded = activePackId === pack.id;
        return (
          <article
            key={pack.id}
            className="flex flex-col overflow-hidden rounded-[23.8px] bg-white transition hover:-translate-y-1"
          >
            <div
              className="relative h-36 w-full"
              style={{ background: pack.previewGradient }}
            >
              <span className="lw-tag absolute left-4 top-4">Free</span>
              <span className="absolute right-4 top-4 inline-flex items-center gap-1 rounded-[4.8px] bg-[#fff2b7] px-2 py-1 text-xs font-bold text-black">
                <Star className="h-3 w-3 fill-black text-black" />
                {pack.rating.toFixed(1)}
              </span>
            </div>

            <div className="flex flex-1 flex-col p-6">
              <h3 className="type-heading-small text-black">{pack.title}</h3>
              <p className="mt-1 text-xs font-bold text-[#2668fd]">by {pack.creator}</p>
              <p className="type-body mt-2.5 flex-1 text-black/80">{pack.description}</p>

              <div className="mt-5 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleLoad(pack)}
                  className={`lw-pill h-[48px] px-5 text-[15px] ${
                    isLoaded ? 'lw-pill-yellow' : 'lw-pill-cream'
                  }`}
                >
                  <Play className="h-4 w-4" />
                  {isLoaded ? 'Previewing' : 'Preview'}
                </button>
                {isConnected && onKeepPack && (
                  <button
                    type="button"
                    onClick={() => {
                      setActivePackId(pack.id);
                      onKeepPack({ ...pack.presetOverrides, sourceMode: 'shader' });
                    }}
                    className="lw-pill lw-pill-blue h-[48px] px-5 text-[15px]"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Keep
                  </button>
                )}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}

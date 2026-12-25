import { useState } from 'react';
import { Calculator, Check, Download, Play, Star, TrendingUp } from 'lucide-react';
import { MARKETPLACE_PACKS, PRICING_TIERS } from '../data/presets';
import type { MarketplacePack, StudioParams } from '../types/studio';
import { computeCreatorRevenueSplit } from '../lib/validation';

interface MarketplaceSectionProps {
  onLoadPack: (overrides: Partial<StudioParams>) => void;
}

export function MarketplaceSection({ onLoadPack }: MarketplaceSectionProps) {
  const [packPrice, setPackPrice] = useState(8);
  const [monthlySales, setMonthlySales] = useState(250);
  const [activePackId, setActivePackId] = useState<string | null>(null);
  const [selectedPlanNotice, setSelectedPlanNotice] = useState<string | null>(null);

  const revenue = computeCreatorRevenueSplit(packPrice, monthlySales);

  const handleLoad = (pack: MarketplacePack) => {
    setActivePackId(pack.id);
    onLoadPack({ ...pack.presetOverrides, sourceMode: 'shader' });
  };

  return (
    <div className="space-y-8">
      {/* Marketplace Shader Packs */}
      <section className="space-y-4">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <span className="font-mono-tech text-[11px] uppercase tracking-wider text-sky-300">
              Curated Shader Marketplace
            </span>
            <h2 className="font-display text-2xl font-bold text-white">
              Load Studio-Ready Glassmorphism Packs
            </h2>
            <p className="mt-1 text-sm text-slate-300">
              Click any shader pack below to load its calibrated WebGL2 preset directly into the live Studio canvas.
            </p>
          </div>
          <span className="font-mono-tech text-xs text-slate-400">
            80% net revenue goes directly to creators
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
                  <div className="absolute left-3 top-3 rounded-lg border border-white/25 bg-[#07090F]/55 px-2 py-0.5 font-mono-tech text-[10px] font-medium text-white backdrop-blur-md">
                    {pack.badge}
                  </div>
                  <div className="absolute right-3 top-3 rounded-lg border border-white/20 bg-[#07090F]/60 px-2 py-0.5 font-mono-tech text-[11px] font-semibold text-sky-200 backdrop-blur-md">
                    {pack.priceLabel}
                  </div>
                </div>

                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display text-base font-semibold text-white">
                        {pack.title}
                      </h3>
                      <p className="text-[11px] text-slate-400">by {pack.creator}</p>
                    </div>
                    <div className="flex items-center gap-1 rounded-md bg-white/5 px-1.5 py-0.5 font-mono-tech text-[10px] text-amber-300">
                      <Star className="h-3 w-3 fill-amber-300" />
                      {pack.rating.toFixed(1)}
                    </div>
                  </div>

                  <p className="mt-2 flex-1 text-xs leading-relaxed text-slate-300">
                    {pack.description}
                  </p>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/10 pt-3">
                    <span className="flex items-center gap-1 font-mono-tech text-[10px] text-slate-400">
                      <Download className="h-3 w-3" />
                      {pack.downloads}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleLoad(pack)}
                      className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                        isLoaded
                          ? 'border border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                          : 'bg-white/10 text-white hover:bg-sky-500/30 hover:text-sky-100'
                      }`}
                    >
                      <Play className="h-3 w-3" />
                      {isLoaded ? 'Loaded in Studio' : 'Load in Studio'}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Pricing Tiers */}
      <section className="space-y-4">
        <div className="text-center">
          <span className="font-mono-tech text-[11px] uppercase tracking-wider text-violet-300">
            Direct Revenue Model
          </span>
          <h2 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">
            Simple, Transparent Creator-First Pricing
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {PRICING_TIERS.map((tier) => (
            <div
              key={tier.id}
              className={`glass-panel relative flex flex-col rounded-2xl p-6 ${
                tier.highlight
                  ? 'border-sky-400/55 shadow-[0_0_40px_rgba(56,189,248,0.16)]'
                  : ''
              }`}
            >
              {tier.badge && (
                <span className="mb-3 inline-flex w-fit rounded-full border border-sky-400/40 bg-sky-500/15 px-2.5 py-0.5 font-mono-tech text-[10px] font-semibold text-sky-200">
                  {tier.badge}
                </span>
              )}
              <h3 className="font-display text-lg font-bold text-white">{tier.name}</h3>
              <div className="mt-2 flex items-baseline gap-1.5">
                <span className="font-display text-3xl font-bold text-white">{tier.priceUsd}</span>
                <span className="text-xs text-slate-400">{tier.cadence}</span>
                {tier.priceInr && (
                  <span className="ml-2 rounded-md border border-white/15 bg-white/5 px-2 py-0.5 font-mono-tech text-[11px] text-sky-200">
                    or {tier.priceInr}/mo
                  </span>
                )}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-300">{tier.description}</p>

              <ul className="my-5 flex-1 space-y-2.5">
                {tier.features.map((feat) => (
                  <li key={feat} className="flex items-start gap-2 text-xs text-slate-200">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-300" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>

              <button
                type="button"
                onClick={() =>
                  setSelectedPlanNotice(
                    `${tier.name} selected — billing checkout will connect in production launch. Enjoy full local Studio & WorkerW access now.`
                  )
                }
                className={`w-full rounded-xl px-4 py-2.5 text-xs font-semibold transition ${
                  tier.highlight
                    ? 'bg-gradient-to-r from-sky-500 to-violet-500 text-white shadow-cyan-glow hover:brightness-110'
                    : 'border border-white/20 bg-white/5 text-white hover:bg-white/15'
                }`}
              >
                {tier.ctaLabel}
              </button>
            </div>
          ))}
        </div>

        {selectedPlanNotice && (
          <div className="rounded-xl border border-sky-400/35 bg-sky-500/10 px-4 py-2.5 text-center text-xs text-sky-200">
            {selectedPlanNotice}
          </div>
        )}
      </section>

      {/* Interactive 80/20 Creator Split Revenue Calculator */}
      <section className="glass-panel rounded-2xl p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-violet-400/40 bg-violet-500/15">
              <Calculator className="h-4 w-4 text-violet-300" />
            </div>
            <div>
              <h3 className="font-display text-lg font-bold text-white">
                80 / 20 Creator Split Revenue Calculator
              </h3>
              <p className="text-xs text-slate-300">
                Model monthly and annual creator earnings from selling LumenWall shader packs.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/35 bg-emerald-500/10 px-2.5 py-1 font-mono-tech text-[11px] font-semibold text-emerald-200">
            <TrendingUp className="h-3.5 w-3.5" />
            Creator Keeps 80%
          </span>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-slate-300">Pack Price (USD)</span>
                <span className="font-mono-tech font-semibold text-sky-200">${packPrice}</span>
              </div>
              <input
                type="range"
                className="lw-slider"
                min={2}
                max={49}
                step={1}
                value={packPrice}
                onChange={(e) => setPackPrice(Number(e.target.value))}
                aria-label="Pack price in USD"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-slate-300">Monthly Sales</span>
                <span className="font-mono-tech font-semibold text-violet-200">
                  {monthlySales.toLocaleString()} units
                </span>
              </div>
              <input
                type="range"
                className="lw-slider"
                min={10}
                max={5000}
                step={10}
                value={monthlySales}
                onChange={(e) => setMonthlySales(Number(e.target.value))}
                aria-label="Monthly sales volume"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3.5">
              <div className="text-[10px] uppercase tracking-wider text-emerald-200/80">
                Your Payout (80%)
              </div>
              <div className="mt-1 font-display text-2xl font-bold text-white">
                ${revenue.creatorMonthly.toLocaleString()}
              </div>
              <div className="font-mono-tech text-[10px] text-emerald-200">per month</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Annual Projection
              </div>
              <div className="mt-1 font-display text-2xl font-bold text-sky-300">
                ${revenue.creatorAnnual.toLocaleString()}
              </div>
              <div className="font-mono-tech text-[10px] text-slate-400">net to creator</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <div className="text-[10px] text-slate-400">Gross Revenue</div>
              <div className="font-mono-tech text-sm font-semibold text-white">
                ${revenue.grossMonthly.toLocaleString()}
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <div className="text-[10px] text-slate-400">Platform Fee (20%)</div>
              <div className="font-mono-tech text-sm font-semibold text-slate-200">
                ${revenue.platformMonthly.toLocaleString()}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

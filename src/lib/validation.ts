import type { LoopPeriodSec, ShaderId, StudioParams } from '../types/studio';

export const VALID_SHADER_IDS: readonly ShaderId[] = [
  'obsidian-prism',
  'aurora-veil',
  'frosted-caustics',
  'iridescent-silk',
  'solar-amber',
  'deep-ocean-bokeh',
] as const;

export const VALID_LOOP_PERIODS: readonly LoopPeriodSec[] = [6, 8, 12] as const;

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function isValidShaderId(value: unknown): value is ShaderId {
  return typeof value === 'string' && VALID_SHADER_IDS.includes(value as ShaderId);
}

export function isValidLoopPeriod(value: unknown): value is LoopPeriodSec {
  return typeof value === 'number' && VALID_LOOP_PERIODS.includes(value as LoopPeriodSec);
}

export function sanitizeStudioParams(
  input: Partial<StudioParams>,
  fallback: StudioParams
): StudioParams {
  return {
    shaderId: isValidShaderId(input.shaderId) ? input.shaderId : fallback.shaderId,
    frostBlur: clamp(input.frostBlur ?? fallback.frostBlur, 0, 1),
    chromaticDispersion: clamp(input.chromaticDispersion ?? fallback.chromaticDispersion, 0, 1),
    refractionSpeed: clamp(input.refractionSpeed ?? fallback.refractionSpeed, 0.25, 2.0),
    loopPeriod: isValidLoopPeriod(input.loopPeriod) ? input.loopPeriod : fallback.loopPeriod,
    hueShift: clamp(input.hueShift ?? fallback.hueShift, -180, 180),
    mouseParallax: clamp(input.mouseParallax ?? fallback.mouseParallax, 0, 1),
    scrimOpacity: clamp(input.scrimOpacity ?? fallback.scrimOpacity, 0, 0.85),
    showDesktopOverlay:
      typeof input.showDesktopOverlay === 'boolean'
        ? input.showDesktopOverlay
        : fallback.showDesktopOverlay,
    showClockHud:
      typeof input.showClockHud === 'boolean' ? input.showClockHud : fallback.showClockHud,
    sourceMode:
      input.sourceMode === 'shader' || input.sourceMode === 'video' || input.sourceMode === 'photo'
        ? input.sourceMode
        : fallback.sourceMode,
  };
}

export function isSafeHttpUrl(urlString: string): boolean {
  try {
    const parsed = new URL(urlString);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export interface CreatorRevenueBreakdown {
  grossMonthly: number;
  creatorMonthly: number;
  platformMonthly: number;
  creatorAnnual: number;
}

/**
 * Computes the 80 / 20 creator marketplace revenue split.
 */
export function computeCreatorRevenueSplit(
  pricePerPackUsd: number,
  monthlySales: number
): CreatorRevenueBreakdown {
  const safePrice = clamp(pricePerPackUsd, 0, 500);
  const safeSales = Math.floor(clamp(monthlySales, 0, 1_000_000));
  const grossMonthly = Math.round(safePrice * safeSales * 100) / 100;
  const creatorMonthly = Math.round(grossMonthly * 0.8 * 100) / 100;
  const platformMonthly = Math.round((grossMonthly - creatorMonthly) * 100) / 100;
  const creatorAnnual = Math.round(creatorMonthly * 12 * 100) / 100;
  return { grossMonthly, creatorMonthly, platformMonthly, creatorAnnual };
}

/**
 * Builds a clean, shareable preset query hash URL without mutating window state.
 */
export function serializePresetConfig(params: StudioParams): Record<string, string | number | boolean> {
  return {
    shaderId: params.shaderId,
    frostBlur: Number(params.frostBlur.toFixed(2)),
    chromaticDispersion: Number(params.chromaticDispersion.toFixed(2)),
    refractionSpeed: Number(params.refractionSpeed.toFixed(2)),
    loopPeriod: params.loopPeriod,
    hueShift: Math.round(params.hueShift),
    mouseParallax: Number(params.mouseParallax.toFixed(2)),
    scrimOpacity: Number(params.scrimOpacity.toFixed(2)),
  };
}

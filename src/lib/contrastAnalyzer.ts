import type { ContrastGrade, ContrastReport, ContrastZoneResult } from '../types/studio';
import { clamp } from './validation';

// Standard #F8FAFC desktop icon label luminance
const LABEL_COLOR = { r: 248, g: 250, b: 252 };
// Scrim base color matching deep obsidian glass (#07090F)
const SCRIM_COLOR = { r: 7, g: 9, b: 15 };

/**
 * Converts an sRGB 8-bit channel (0..255) to linear light per WCAG 2.1.
 */
export function srgbToLinear(channel: number): number {
  const c = clamp(channel, 0, 255) / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/**
 * Computes WCAG 2.1 relative luminance for an RGB triplet (0..255).
 */
export function relativeLuminance(r: number, g: number, b: number): number {
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}

/**
 * Computes WCAG 2.1 contrast ratio between two relative luminances (>= 1.0).
 */
export function contrastRatio(lumA: number, lumB: number): number {
  const l1 = Math.max(clamp(lumA, 0, 1), clamp(lumB, 0, 1));
  const l2 = Math.min(clamp(lumA, 0, 1), clamp(lumB, 0, 1));
  return (l1 + 0.05) / (l2 + 0.05);
}

export const LABEL_LUMINANCE = relativeLuminance(LABEL_COLOR.r, LABEL_COLOR.g, LABEL_COLOR.b);
export const SCRIM_LUMINANCE = relativeLuminance(SCRIM_COLOR.r, SCRIM_COLOR.g, SCRIM_COLOR.b);

export function gradeContrastRatio(ratio: number): ContrastGrade {
  if (ratio >= 7.0) return 'AAA';
  if (ratio >= 4.5) return 'AA';
  return 'WARN';
}

/**
 * Composites a dark obsidian glass scrim of opacity alpha over a background luminance.
 * Operates linearly to match physical light attenuation accurately.
 */
export function applyScrimLuminance(bgLum: number, scrimAlpha: number): number {
  const a = clamp(scrimAlpha, 0, 1);
  return clamp(bgLum * (1 - a) + SCRIM_LUMINANCE * a, 0, 1);
}

/**
 * Solves analytically for the minimum scrim opacity in [0, 0.85] that achieves
 * at least targetRatio (default 4.5:1 AA) against white desktop icon labels.
 *
 * When currentScrimAlpha is supplied, raw background luminance is estimated first
 * by inverting the active scrim so repeated clicks stay idempotent.
 */
export function computeAutoBalanceScrim(
  observedWorstLum: number,
  currentScrimAlpha = 0,
  targetRatio = 4.5,
  maxScrim = 0.85
): number {
  const safeCurrent = clamp(currentScrimAlpha, 0, 0.92);
  const denom = Math.max(1 - safeCurrent, 0.08);
  const rawBgLum = clamp((observedWorstLum - SCRIM_LUMINANCE * safeCurrent) / denom, 0, 1);

  const maxAllowedLum = (LABEL_LUMINANCE + 0.05) / Math.max(targetRatio, 1.0) - 0.05;
  if (rawBgLum <= maxAllowedLum) {
    return 0;
  }

  const gap = rawBgLum - SCRIM_LUMINANCE;
  if (gap <= 1e-6) return 0;

  const neededAlpha = (rawBgLum - maxAllowedLum) / gap;
  return Number(clamp(neededAlpha, 0, maxScrim).toFixed(2));
}

function summarizeZone(
  zone: 'icon-column' | 'taskbar',
  luminances: number[]
): ContrastZoneResult {
  if (luminances.length === 0) {
    const ratio = contrastRatio(LABEL_LUMINANCE, SCRIM_LUMINANCE);
    return {
      zone,
      avgLuminance: SCRIM_LUMINANCE,
      worstLuminance: SCRIM_LUMINANCE,
      contrastRatio: Number(ratio.toFixed(2)),
      grade: gradeContrastRatio(ratio),
    };
  }

  let sum = 0;
  for (let i = 0; i < luminances.length; i++) sum += luminances[i];
  const avgLuminance = sum / luminances.length;

  const sorted = [...luminances].sort((a, b) => a - b);
  // 92nd percentile represents realistic worst-case label background without 1-pixel outlier jitter
  const pIndex = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.92));
  const worstLuminance = sorted[pIndex];

  const ratio = contrastRatio(LABEL_LUMINANCE, worstLuminance);
  return {
    zone,
    avgLuminance: Number(avgLuminance.toFixed(4)),
    worstLuminance: Number(worstLuminance.toFixed(4)),
    contrastRatio: Number(ratio.toFixed(2)),
    grade: gradeContrastRatio(ratio),
  };
}

/**
 * Computes contrast metrics directly from a raw RGBA ImageData-like buffer.
 * Pure function so it can be unit-tested in Node without DOM dependencies.
 */
export function analyzeRgbaBuffer(
  pixels: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  currentScrimAlpha = 0,
  targetRatio = 4.5
): ContrastReport {
  const iconLums: number[] = [];
  const taskbarLums: number[] = [];

  if (width > 0 && height > 0 && pixels.length >= width * height * 4) {
    const iconColMaxX = Math.max(1, Math.floor(width * 0.14));
    const iconColMaxY = Math.max(1, Math.floor(height * 0.86));
    const taskbarMinY = Math.max(0, Math.floor(height * 0.9));

    const stepX = Math.max(1, Math.floor(width / 80));
    const stepY = Math.max(1, Math.floor(height / 45));

    for (let y = 0; y < height; y += stepY) {
      for (let x = 0; x < width; x += stepX) {
        const idx = (y * width + x) * 4;
        const r = pixels[idx];
        const g = pixels[idx + 1];
        const b = pixels[idx + 2];
        const lum = relativeLuminance(r, g, b);
        if (x <= iconColMaxX && y <= iconColMaxY) {
          iconLums.push(lum);
        }
        if (y >= taskbarMinY) {
          taskbarLums.push(lum);
        }
      }
    }
  }

  const iconColumn = summarizeZone('icon-column', iconLums);
  const taskbar = summarizeZone('taskbar', taskbarLums);
  const overallRatio = Number(Math.min(iconColumn.contrastRatio, taskbar.contrastRatio).toFixed(2));
  const worstOverallLum = Math.max(iconColumn.worstLuminance, taskbar.worstLuminance);
  const recommendedScrim = computeAutoBalanceScrim(worstOverallLum, currentScrimAlpha, targetRatio);

  return {
    overallRatio,
    overallGrade: gradeContrastRatio(overallRatio),
    iconColumn,
    taskbar,
    recommendedScrim,
    timestamp: Date.now(),
  };
}

let cachedSampleCanvas: HTMLCanvasElement | null = null;

/**
 * Samples live pixels from a studio WebGL/2D canvas using a tiny offscreen copy
 * to keep GPU readback extremely cheap (< 0.5 ms per sample).
 */
export function sampleCanvasContrast(
  sourceCanvas: HTMLCanvasElement,
  currentScrimAlpha: number
): ContrastReport | null {
  if (typeof document === 'undefined') return null;
  if (sourceCanvas.width === 0 || sourceCanvas.height === 0) return null;

  const sampleW = 160;
  const sampleH = 90;

  if (!cachedSampleCanvas) {
    cachedSampleCanvas = document.createElement('canvas');
  }
  cachedSampleCanvas.width = sampleW;
  cachedSampleCanvas.height = sampleH;

  const ctx = cachedSampleCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  try {
    ctx.drawImage(sourceCanvas, 0, 0, sampleW, sampleH);
    const img = ctx.getImageData(0, 0, sampleW, sampleH);
    return analyzeRgbaBuffer(img.data, sampleW, sampleH, currentScrimAlpha);
  } catch {
    return null;
  }
}

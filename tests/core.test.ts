import { describe, expect, it } from 'vitest';
import {
  LABEL_LUMINANCE,
  SCRIM_LUMINANCE,
  analyzeRgbaBuffer,
  applyScrimLuminance,
  computeAutoBalanceScrim,
  contrastRatio,
  gradeContrastRatio,
  relativeLuminance,
  srgbToLinear,
} from '../src/lib/contrastAnalyzer';
import {
  buildMseMatrix,
  computeFramePairMse,
  cosineCrossfadeWeights,
  findBestLoopWindow,
} from '../src/lib/loopAnalyzer';
import {
  computeCreatorRevenueSplit,
  isSafeHttpUrl,
  isValidLoopPeriod,
  isValidShaderId,
  sanitizeStudioParams,
} from '../src/lib/validation';
import { DEFAULT_STUDIO_PARAMS, MARKETPLACE_PACKS, SHADER_PRESETS } from '../src/data/presets';
import { DMG_DOWNLOAD_URL, EXE_DOWNLOAD_URL } from '../src/lib/companionBridge';
import { RESEARCH_GAPS, RESEARCH_PAPERS } from '../src/data/researchPapers';

function solidFrame(r: number, g: number, b: number, pixels = 16): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(pixels * 4);
  for (let i = 0; i < pixels * 4; i += 4) {
    buf[i] = r;
    buf[i + 1] = g;
    buf[i + 2] = b;
    buf[i + 3] = 255;
  }
  return buf;
}

describe('contrastAnalyzer (WCAG 2.1)', () => {
  it('computes accurate relative luminance for black and white', () => {
    expect(srgbToLinear(0)).toBe(0);
    expect(srgbToLinear(255)).toBeCloseTo(1, 5);
    expect(relativeLuminance(0, 0, 0)).toBe(0);
    expect(relativeLuminance(255, 255, 255)).toBeCloseTo(1, 5);
    expect(contrastRatio(1, 0)).toBeCloseTo(21, 3);
    expect(contrastRatio(0.5, 0.5)).toBeCloseTo(1, 5);
  });

  it('grades contrast ratios into AAA / AA / WARN', () => {
    expect(gradeContrastRatio(8.5)).toBe('AAA');
    expect(gradeContrastRatio(4.5)).toBe('AA');
    expect(gradeContrastRatio(3.2)).toBe('WARN');
  });

  it('computes auto-balance scrim achieving >= 4.5:1 on bright backgrounds', () => {
    const brightWhite = 0.95;
    const needed = computeAutoBalanceScrim(brightWhite, 0, 4.5);
    expect(needed).toBeGreaterThan(0.5);
    expect(needed).toBeLessThanOrEqual(0.85);

    const balancedLum = applyScrimLuminance(brightWhite, needed);
    const resultingRatio = contrastRatio(LABEL_LUMINANCE, balancedLum);
    expect(resultingRatio).toBeGreaterThanOrEqual(4.4);
  });

  it('returns zero scrim when background is already dark', () => {
    expect(computeAutoBalanceScrim(SCRIM_LUMINANCE, 0, 4.5)).toBe(0);
    expect(computeAutoBalanceScrim(0.02, 0.1, 4.5)).toBe(0);
  });

  it('analyzes RGBA buffer across icon column and taskbar safe zones', () => {
    const w = 100;
    const h = 60;
    const brightBuf = solidFrame(230, 235, 240, w * h);
    const reportBright = analyzeRgbaBuffer(brightBuf, w, h, 0, 4.5);
    expect(reportBright.overallGrade).toBe('WARN');
    expect(reportBright.recommendedScrim).toBeGreaterThan(0.5);

    const darkBuf = solidFrame(10, 14, 24, w * h);
    const reportDark = analyzeRgbaBuffer(darkBuf, w, h, 0, 4.5);
    expect(reportDark.overallGrade).toBe('AAA');
    expect(reportDark.recommendedScrim).toBe(0);
  });
});

describe('loopAnalyzer (MSE seam optimizer)', () => {
  it('returns zero MSE for identical frames and positive MSE for differing frames', () => {
    const a = solidFrame(40, 80, 120);
    const b = solidFrame(40, 80, 120);
    const c = solidFrame(220, 200, 180);
    expect(computeFramePairMse(a, b)).toBe(0);
    expect(computeFramePairMse(a, c)).toBeGreaterThan(0.2);
  });

  it('builds a symmetric MSE matrix with zero diagonal', () => {
    const frames = [
      { data: solidFrame(0, 0, 0) },
      { data: solidFrame(120, 120, 120) },
      { data: solidFrame(255, 255, 255) },
    ];
    const m = buildMseMatrix(frames);
    expect(m[0][0]).toBe(0);
    expect(m[1][1]).toBe(0);
    expect(m[0][2]).toBeCloseTo(m[2][0], 6);
    expect(m[0][2]).toBeGreaterThan(m[0][1]);
  });

  it('finds the exact optimal loop window with lowest seam discontinuity', () => {
    // Frame 1 and Frame 6 are nearly identical -> optimal loop should pick [1, 6]
    const frames = [
      { timeSec: 0, data: solidFrame(250, 10, 10) },
      { timeSec: 1, data: solidFrame(30, 80, 160) },
      { timeSec: 2, data: solidFrame(90, 120, 200) },
      { timeSec: 3, data: solidFrame(150, 160, 220) },
      { timeSec: 4, data: solidFrame(200, 190, 230) },
      { timeSec: 5, data: solidFrame(90, 110, 180) },
      { timeSec: 6, data: solidFrame(32, 82, 161) },
      { timeSec: 7, data: solidFrame(220, 20, 20) },
    ];
    const result = findBestLoopWindow(frames, 0.4);
    expect(result.startIndex).toBe(1);
    expect(result.endIndex).toBe(6);
    expect(result.durationSec).toBe(5);
    expect(result.qualityPercent).toBeGreaterThan(95);
  });

  it('maintains equal-power energy conservation in cosine cross-fade weights', () => {
    for (const u of [0, 0.25, 0.5, 0.75, 1]) {
      const { outWeight, inWeight } = cosineCrossfadeWeights(u);
      expect(outWeight * outWeight + inWeight * inWeight).toBeCloseTo(1, 6);
    }
  });
});

describe('validation, presets, and research integrity', () => {
  it('validates shader ids, loop periods, and clamps out-of-range params', () => {
    expect(isValidShaderId('obsidian-prism')).toBe(true);
    expect(isValidShaderId('invalid-shader')).toBe(false);
    expect(isValidLoopPeriod(8)).toBe(true);
    expect(isValidLoopPeriod(9)).toBe(false);

    const sanitized = sanitizeStudioParams(
      {
        shaderId: 'unknown' as never,
        frostBlur: 99,
        chromaticDispersion: -2,
        refractionSpeed: 0.01,
        hueShift: 400,
        scrimOpacity: 0.99,
      },
      DEFAULT_STUDIO_PARAMS
    );
    expect(sanitized.shaderId).toBe(DEFAULT_STUDIO_PARAMS.shaderId);
    expect(sanitized.frostBlur).toBe(1);
    expect(sanitized.chromaticDispersion).toBe(0);
    expect(sanitized.refractionSpeed).toBe(0.25);
    expect(sanitized.hueShift).toBe(180);
    expect(sanitized.scrimOpacity).toBe(0.85);
  });

  it('enforces safe http/https URLs only', () => {
    expect(isSafeHttpUrl('https://lumenwall-studio.vercel.app')).toBe(true);
    expect(isSafeHttpUrl('http://127.0.0.1:47890/api/health')).toBe(true);
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('file:///C:/Windows')).toBe(false);
  });

  it('computes accurate 80/20 creator revenue split', () => {
    const split = computeCreatorRevenueSplit(10, 100);
    expect(split.grossMonthly).toBe(1000);
    expect(split.creatorMonthly).toBe(800);
    expect(split.platformMonthly).toBe(200);
    expect(split.creatorAnnual).toBe(9600);
  });

  it('ships 6 shader presets and all marketplace packs are free', () => {
    expect(SHADER_PRESETS).toHaveLength(6);
    expect(MARKETPLACE_PACKS.length).toBeGreaterThanOrEqual(6);
    for (const pack of MARKETPLACE_PACKS) {
      expect(pack.priceUsd).toBe(0);
      expect(pack.priceLabel).toBe('Free');
    }
    expect(RESEARCH_PAPERS).toHaveLength(35);
    expect(RESEARCH_GAPS).toHaveLength(5);
    expect(EXE_DOWNLOAD_URL.endsWith('/LumenWall.exe')).toBe(true);
    expect(DMG_DOWNLOAD_URL.endsWith('/LumenWall.dmg')).toBe(true);
  });
});

export type ShaderId =
  | 'obsidian-prism'
  | 'aurora-veil'
  | 'frosted-caustics'
  | 'iridescent-silk'
  | 'solar-amber'
  | 'deep-ocean-bokeh';

export type LoopPeriodSec = 6 | 8 | 12;

export type SourceMode = 'shader' | 'video' | 'photo';

export interface StudioParams {
  shaderId: ShaderId;
  frostBlur: number;          // 0..1
  chromaticDispersion: number; // 0..1
  refractionSpeed: number;    // 0.25..2.0
  loopPeriod: LoopPeriodSec;  // strictly periodic period in seconds
  hueShift: number;           // -180..180 degrees
  mouseParallax: number;      // 0..1
  scrimOpacity: number;       // 0..0.85
  showDesktopOverlay: boolean;
  showClockHud: boolean;
  sourceMode: SourceMode;
}

export interface ShaderPreset {
  id: ShaderId;
  name: string;
  tagline: string;
  category: 'Obsidian' | 'Aurora' | 'Caustics' | 'Iridescent' | 'Amber' | 'Ocean';
  accentHex: string;
  secondaryHex: string;
  params: Pick<
    StudioParams,
    | 'shaderId'
    | 'frostBlur'
    | 'chromaticDispersion'
    | 'refractionSpeed'
    | 'loopPeriod'
    | 'hueShift'
    | 'mouseParallax'
    | 'scrimOpacity'
  >;
}

export interface MarketplacePack {
  id: string;
  title: string;
  creator: string;
  priceLabel: string;
  priceUsd: number;
  downloads: string;
  rating: number;
  shaderId: ShaderId;
  previewGradient: string;
  badge: 'Free' | 'Included' | 'Pro Pack' | 'Creator Drop';
  description: string;
  presetOverrides: Partial<StudioParams>;
}

export interface PricingTier {
  id: 'free' | 'pro' | 'creator';
  name: string;
  priceUsd: string;
  priceInr?: string;
  cadence: string;
  highlight?: boolean;
  badge?: string;
  description: string;
  features: string[];
  ctaLabel: string;
}

export type ContrastGrade = 'AAA' | 'AA' | 'WARN';

export interface ContrastZoneResult {
  zone: 'icon-column' | 'taskbar';
  avgLuminance: number;       // 0..1 WCAG relative luminance
  worstLuminance: number;     // 95th percentile bright spot luminance
  contrastRatio: number;      // vs #F8FAFC label text
  grade: ContrastGrade;
}

export interface ContrastReport {
  overallRatio: number;
  overallGrade: ContrastGrade;
  iconColumn: ContrastZoneResult;
  taskbar: ContrastZoneResult;
  recommendedScrim: number;   // exact scrim opacity needed for >= 4.5:1
  timestamp: number;
}

export interface FrameThumbnail {
  index: number;
  timeSec: number;
  width: number;
  height: number;
  data: Uint8ClampedArray;
  dataUrl: string;
}

export interface LoopWindowResult {
  startIndex: number;
  endIndex: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  mseScore: number;           // 0..1 normalized perceptual MSE at seam
  qualityPercent: number;     // 0..100 higher is smoother
  matrix: number[][];         // symmetric N x N normalized MSE matrix
  recommendedCrossfadeSec: number;
}

export type ExportResolution = '720p' | '1080p';
export type ExportFps = 30 | 60;

export interface ExportProgress {
  phase: 'idle' | 'recording' | 'finalizing' | 'done' | 'error';
  percent: number;
  message: string;
  mimeType?: string;
}

export interface BridgeHealth {
  connected: boolean;
  version?: string;
  backend?: string;
  attached?: boolean;
  attachMode?: string | null;
  osWallpaperSynced?: boolean;
  lockscreenSynced?: boolean;
  kept?: boolean;
  deleted?: boolean;
  paused?: boolean;
  pauseReason?: string | null;
  activeUrl?: string | null;
  batteryMode?: boolean;
  checkedAt: number;
  error?: string;
}

export interface ResearchPaper {
  id: number;
  authors: string;
  year: string;
  title: string;
  venue: string;
  identifier: string;
  contribution: string;
  lumenwallRole: string;
  gapTag:
    | 'Loop Seam'
    | 'Eulerian Motion'
    | 'Optical Flow & VFI'
    | 'Diffusion & 3D'
    | 'Perceptual Quality'
    | 'OS Compositing & Power';
}

export interface ResearchGapMapping {
  gapNumber: 1 | 2 | 3 | 4 | 5;
  title: string;
  problem: string;
  solution: string;
  modules: string[];
  paperIds: number[];
}

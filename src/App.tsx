import { useCallback, useEffect, useMemo, useState } from 'react';
import { MonitorPlay, ShieldCheck, Sparkles, Zap } from 'lucide-react';
import { DEFAULT_STUDIO_PARAMS } from './data/presets';
import type {
  BridgeHealth,
  ContrastReport,
  FrameThumbnail,
  LoopWindowResult,
  StudioParams,
} from './types/studio';
import { isValidLoopPeriod, isValidShaderId, sanitizeStudioParams } from './lib/validation';
import { probeBridgeHealth } from './lib/companionBridge';
import { Navbar, type ActiveTab } from './components/Navbar';
import { StudioCanvas } from './components/StudioCanvas';
import { ControlPanel } from './components/ControlPanel';
import { LoopOptimizerPanel } from './components/LoopOptimizerPanel';
import { MarketplaceSection } from './components/MarketplaceSection';
import { ResearchViewer } from './components/ResearchViewer';
import { DesktopConnectModal } from './components/DesktopConnectModal';

function parseUrlWallpaperParams(): { isWallpaperMode: boolean; params: StudioParams } {
  if (typeof window === 'undefined') {
    return { isWallpaperMode: false, params: DEFAULT_STUDIO_PARAMS };
  }
  const qs = new URLSearchParams(window.location.search);
  const isWallpaperMode = qs.get('wallpaper') === '1';

  const patch: Partial<StudioParams> = {};
  const shader = qs.get('shader');
  if (isValidShaderId(shader)) patch.shaderId = shader;

  const num = (key: string): number | undefined => {
    const raw = qs.get(key);
    if (raw === null) return undefined;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : undefined;
  };

  patch.frostBlur = num('frost');
  patch.chromaticDispersion = num('disp');
  patch.refractionSpeed = num('speed');
  const period = num('period');
  if (period !== undefined && isValidLoopPeriod(period)) {
    patch.loopPeriod = period;
  }
  patch.hueShift = num('hue');
  patch.scrimOpacity = num('scrim');

  return {
    isWallpaperMode,
    params: sanitizeStudioParams(patch, DEFAULT_STUDIO_PARAMS),
  };
}

export function App() {
  const initial = useMemo(() => parseUrlWallpaperParams(), []);
  const [params, setParams] = useState<StudioParams>(initial.params);
  const [activeTab, setActiveTab] = useState<ActiveTab>('studio');
  const [connectOpen, setConnectOpen] = useState(false);
  const [contrast, setContrast] = useState<ContrastReport | null>(null);
  const [bridgeHealth, setBridgeHealth] = useState<BridgeHealth | null>(null);

  const [photoImage, setPhotoImage] = useState<HTMLImageElement | null>(null);
  const [photoName, setPhotoName] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [frames, setFrames] = useState<FrameThumbnail[]>([]);
  const [loopWindow, setLoopWindow] = useState<LoopWindowResult | null>(null);

  const updateParams = useCallback((patch: Partial<StudioParams>) => {
    setParams((prev) => sanitizeStudioParams({ ...prev, ...patch }, prev));
  }, []);

  const handleContrastSample = useCallback((report: ContrastReport) => {
    setContrast(report);
  }, []);

  // Revoke object URLs on replacement/unmount to prevent memory leaks
  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  // Passive bridge health probe once on load (non-blocking)
  useEffect(() => {
    if (initial.isWallpaperMode) return;
    let cancelled = false;
    void probeBridgeHealth(1200).then((health) => {
      if (!cancelled) setBridgeHealth(health);
    });
    return () => {
      cancelled = true;
    };
  }, [initial.isWallpaperMode]);

  const handleVideoLoaded = useCallback(
    (nextUrl: string, result: LoopWindowResult, nextFrames: FrameThumbnail[]) => {
      setVideoUrl((prev) => {
        if (prev && prev !== nextUrl) URL.revokeObjectURL(prev);
        return nextUrl;
      });
      setLoopWindow(result);
      setFrames(nextFrames);
      updateParams({ sourceMode: 'video' });
      setActiveTab('studio');
    },
    [updateParams]
  );

  const handlePhotoLoaded = useCallback(
    (img: HTMLImageElement, fileName: string) => {
      setPhotoImage(img);
      setPhotoName(fileName);
      updateParams({ sourceMode: 'photo' });
      setActiveTab('studio');
    },
    [updateParams]
  );

  const handleLoadPack = useCallback(
    (overrides: Partial<StudioParams>) => {
      updateParams({ ...overrides, sourceMode: 'shader' });
      setActiveTab('studio');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [updateParams]
  );

  // Chromeless fullscreen player mode for native Windows WorkerW Edge --app
  if (initial.isWallpaperMode) {
    return (
      <StudioCanvas
        params={{ ...params, showDesktopOverlay: false, showClockHud: false }}
        photoImage={null}
        videoUrl={null}
        loopWindow={null}
        onContrastSample={() => {}}
        fullscreenPlayer
      />
    );
  }

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[#07090F] text-slate-100">
      {/* Subtle blurred aurora ambient backdrop */}
      <div className="aurora-bg" aria-hidden="true">
        <div className="aurora-blob-cyan" />
        <div className="aurora-blob-violet" />
        <div className="aurora-blob-deep" />
      </div>

      <div className="relative z-10 flex min-h-screen flex-col">
        <Navbar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          onOpenConnect={() => setConnectOpen(true)}
          bridgeHealth={bridgeHealth}
        />

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-3 py-5 sm:px-6 sm:py-6">
          {activeTab === 'studio' && (
            <div className="space-y-6">
              {/* Compact Studio Hero */}
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
                <div>
                  <div className="mb-1.5 inline-flex items-center gap-1.5 rounded-full border border-sky-400/35 bg-sky-500/10 px-2.5 py-0.5 font-mono-tech text-[10px] font-medium text-sky-200">
                    <Sparkles className="h-3 w-3" />
                    Zero-Seam Periodic WebGL2 • WCAG 2.1 Guard • Native WorkerW
                  </div>
                  <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                    LumenWall Live Wallpaper Studio
                  </h1>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
                  <span className="glass-pill flex items-center gap-1 rounded-lg px-2.5 py-1 font-mono-tech">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
                    {contrast ? `${contrast.overallGrade} ${contrast.overallRatio.toFixed(1)}:1` : 'Measuring…'}
                  </span>
                  <span className="glass-pill flex items-center gap-1 rounded-lg px-2.5 py-1 font-mono-tech">
                    <Zap className="h-3.5 w-3.5 text-amber-300" />
                    Battery Auto-Pause
                  </span>
                </div>
              </div>

              {/* Studio Workbench Grid */}
              <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
                <div className="space-y-4">
                  <StudioCanvas
                    params={params}
                    photoImage={photoImage}
                    videoUrl={videoUrl}
                    loopWindow={loopWindow}
                    onContrastSample={handleContrastSample}
                  />

                  {/* Quick Capability Strip */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <button
                      type="button"
                      onClick={() => setActiveTab('loop-lab')}
                      className="glass-panel-subtle rounded-2xl p-3.5 text-left transition hover:border-sky-400/40"
                    >
                      <div className="font-mono-tech text-[10px] text-sky-300">01 • LOOP LAB</div>
                      <div className="mt-0.5 font-display text-sm font-semibold text-white">
                        Upload Video or Photo
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        MSE seam finder & Eulerian sinusoidal photo warp
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('marketplace')}
                      className="glass-panel-subtle rounded-2xl p-3.5 text-left transition hover:border-violet-400/40"
                    >
                      <div className="font-mono-tech text-[10px] text-violet-300">02 • MARKETPLACE</div>
                      <div className="mt-0.5 font-display text-sm font-semibold text-white">
                        Creator Packs & 80/20 Split
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        Instant shader presets & transparent revenue calculator
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConnectOpen(true)}
                      className="glass-panel-subtle rounded-2xl p-3.5 text-left transition hover:border-emerald-400/40"
                    >
                      <div className="font-mono-tech text-[10px] text-emerald-300">03 • WORKERW</div>
                      <div className="mt-0.5 flex items-center gap-1.5 font-display text-sm font-semibold text-white">
                        <MonitorPlay className="h-3.5 w-3.5 text-emerald-300" />
                        Native Windows Engine
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        Embed behind desktop icons with fullscreen pause
                      </p>
                    </button>
                  </div>
                </div>

                <ControlPanel
                  params={params}
                  onChange={updateParams}
                  contrast={contrast}
                  photoImage={photoImage}
                />
              </div>
            </div>
          )}

          {activeTab === 'loop-lab' && (
            <LoopOptimizerPanel
              onVideoLoaded={handleVideoLoaded}
              onPhotoLoaded={handlePhotoLoaded}
              onResetToShader={() => {
                updateParams({ sourceMode: 'shader' });
                setActiveTab('studio');
              }}
              frames={frames}
              loopWindow={loopWindow}
              activePhotoName={photoName}
              sourceMode={params.sourceMode}
            />
          )}

          {activeTab === 'marketplace' && <MarketplaceSection onLoadPack={handleLoadPack} />}

          {activeTab === 'research' && <ResearchViewer />}
        </main>

        <footer className="mt-10 border-t border-white/10 px-4 py-5 text-center text-xs text-slate-400 sm:px-6">
          <div className="mx-auto flex max-w-[1440px] flex-col items-center justify-between gap-2 sm:flex-row">
            <span>
              <strong className="font-display text-slate-200">LumenWall Studio</strong> — Seamless Periodic WebGL2 & Native Windows WorkerW Engine
            </span>
            <span className="font-mono-tech text-[11px]">
              35-Paper Research Basis • Dual-Layer OS Wallpaper • Bridge 127.0.0.1:47890
            </span>
          </div>
        </footer>
      </div>

      <DesktopConnectModal
        open={connectOpen}
        onClose={() => setConnectOpen(false)}
        params={params}
        bridgeHealth={bridgeHealth}
        onHealthUpdate={setBridgeHealth}
      />
    </div>
  );
}

export default App;

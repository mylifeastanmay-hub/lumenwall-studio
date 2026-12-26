import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Loader2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react';
import { DEFAULT_STUDIO_PARAMS } from './data/presets';
import type {
  BridgeHealth,
  ContrastReport,
  FrameThumbnail,
  LoopWindowResult,
  StudioParams,
} from './types/studio';
import { isValidLoopPeriod, isValidShaderId, sanitizeStudioParams } from './lib/validation';
import {
  buildWallpaperPlayerUrl,
  deleteWallpaper,
  detectPlatform,
  keepShaderWallpaper,
  keepVideoWallpaper,
  probeBridgeHealth,
  triggerDmgDownload,
  triggerExeDownload,
} from './lib/companionBridge';
import { analyzeVideoFile } from './lib/loopAnalyzer';
import { Navbar, type ActiveTab } from './components/Navbar';
import { StudioCanvas } from './components/StudioCanvas';
import { ControlPanel } from './components/ControlPanel';
import { LoopOptimizerPanel } from './components/LoopOptimizerPanel';
import { MarketplaceSection } from './components/MarketplaceSection';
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
  const quickVideoInputRef = useRef<HTMLInputElement | null>(null);

  const [params, setParams] = useState<StudioParams>(initial.params);
  const [activeTab, setActiveTab] = useState<ActiveTab>('studio');
  const [connectOpen, setConnectOpen] = useState(false);
  const [contrast, setContrast] = useState<ContrastReport | null>(null);
  const [bridgeHealth, setBridgeHealth] = useState<BridgeHealth | null>(null);

  const [photoImage, setPhotoImage] = useState<HTMLImageElement | null>(null);
  const [photoName, setPhotoName] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoName, setVideoName] = useState<string | null>(null);
  const [frames, setFrames] = useState<FrameThumbnail[]>([]);
  const [loopWindow, setLoopWindow] = useState<LoopWindowResult | null>(null);

  const [actionBusy, setActionBusy] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionKind, setActionKind] = useState<'ok' | 'err'>('ok');
  const [waitingAfterDownload, setWaitingAfterDownload] = useState(false);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://lumenwall-studio.vercel.app';

  const updateParams = useCallback((patch: Partial<StudioParams>) => {
    setParams((prev) => sanitizeStudioParams({ ...prev, ...patch }, prev));
  }, []);

  const handleContrastSample = useCallback((report: ContrastReport) => {
    setContrast(report);
  }, []);

  const refreshBridge = useCallback(async () => {
    const h = await probeBridgeHealth(1200);
    setBridgeHealth(h);
    if (h.connected) setWaitingAfterDownload(false);
    return h;
  }, []);

  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  // Passive bridge check on load and window focus
  useEffect(() => {
    if (initial.isWallpaperMode) return;
    void refreshBridge();
    const onFocus = () => void refreshBridge();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [initial.isWallpaperMode, refreshBridge]);

  // Auto-poll every 3s right after clicking Download so we connect automatically once opened
  useEffect(() => {
    if (!waitingAfterDownload || bridgeHealth?.connected) return;
    const id = window.setInterval(() => void refreshBridge(), 3000);
    return () => window.clearInterval(id);
  }, [waitingAfterDownload, bridgeHealth?.connected, refreshBridge]);

  const handleVideoLoaded = useCallback(
    (nextUrl: string, file: File, result: LoopWindowResult, nextFrames: FrameThumbnail[]) => {
      setVideoUrl((prev) => {
        if (prev && prev !== nextUrl) URL.revokeObjectURL(prev);
        return nextUrl;
      });
      setVideoFile(file);
      setVideoName(file.name);
      setLoopWindow(result);
      setFrames(nextFrames);
      updateParams({ sourceMode: 'video' });
      setActiveTab('studio');
      setActionKind('ok');
      setActionMsg(`Video "${file.name}" fitted to frame! Click Keep Wallpaper to set it live.`);
    },
    [updateParams]
  );

  const handleQuickVideoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setActionBusy(true);
    setActionMsg(`Fitting "${file.name}" into your laptop frame…`);
    setActionKind('ok');
    try {
      const analyzed = await analyzeVideoFile(file, 16);
      handleVideoLoaded(analyzed.objectUrl, file, analyzed.result, analyzed.frames);
    } catch (err) {
      setActionKind('err');
      setActionMsg(err instanceof Error ? err.message : 'Could not load that video file.');
    } finally {
      setActionBusy(false);
      e.target.value = '';
    }
  };

  const handlePhotoLoaded = useCallback(
    (img: HTMLImageElement, fileName: string) => {
      setPhotoImage(img);
      setPhotoName(fileName);
      updateParams({ sourceMode: 'photo' });
      setActiveTab('studio');
    },
    [updateParams]
  );

  const handleKeepWallpaper = useCallback(
    async (overrideParams?: StudioParams) => {
      const active = overrideParams ?? params;
      setActionBusy(true);
      try {
        if (active.sourceMode === 'video' && videoFile && !overrideParams) {
          setActionMsg(`Applying "${videoFile.name}" to your Desktop & Lock Screen…`);
          setActionKind('ok');
          const res = await keepVideoWallpaper(videoFile, active);
          setActionKind(res.ok ? 'ok' : 'err');
          setActionMsg(res.message);
        } else {
          const url = buildWallpaperPlayerUrl(origin, active);
          const res = await keepShaderWallpaper(url, active);
          setActionKind(res.ok ? 'ok' : 'err');
          setActionMsg(res.message);
        }
        await refreshBridge();
      } finally {
        setActionBusy(false);
      }
    },
    [origin, params, videoFile, refreshBridge]
  );

  const handleDeleteWallpaper = useCallback(async () => {
    setActionBusy(true);
    try {
      const res = await deleteWallpaper();
      setActionKind(res.ok ? 'ok' : 'err');
      setActionMsg(res.message);
      await refreshBridge();
    } finally {
      setActionBusy(false);
    }
  }, [refreshBridge]);

  const handleLoadPack = useCallback(
    (overrides: Partial<StudioParams>) => {
      updateParams({ ...overrides, sourceMode: 'shader' });
      setActiveTab('studio');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [updateParams]
  );

  const handleKeepPack = useCallback(
    async (overrides: Partial<StudioParams>) => {
      const next = sanitizeStudioParams({ ...params, ...overrides, sourceMode: 'shader' }, params);
      setParams(next);
      setActiveTab('studio');
      await handleKeepWallpaper(next);
    },
    [params, handleKeepWallpaper]
  );

  const handleOneClickDownload = (targetOs: 'windows' | 'mac') => {
    if (targetOs === 'mac') {
      triggerDmgDownload();
      setActionMsg(
        'Downloading LumenWall.dmg — drag LumenWall into Applications and open it once, then click Keep Wallpaper!'
      );
    } else {
      triggerExeDownload();
      setActionMsg(
        'Downloading LumenWall.exe — open it once (no PowerShell needed), then click Keep Wallpaper!'
      );
    }
    setWaitingAfterDownload(true);
    setActionKind('ok');
  };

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

  const isConnected = Boolean(bridgeHealth?.connected);
  const detectedOs = useMemo(() => detectPlatform(), []);

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[#07090F] text-slate-100">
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
              {/* Compact Hero */}
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
                <div>
                  <div className="mb-1.5 inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/10 px-2.5 py-0.5 font-mono-tech text-[10px] font-medium text-emerald-200">
                    <Sparkles className="h-3 w-3" />
                    100% Free • Desktop + Lock Screen • Ultra-Low Battery Eco Mode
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
                    Near-0% Background Load
                  </span>
                </div>
              </div>

              {/* Studio Workbench */}
              <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
                <div className="space-y-4">
                  <StudioCanvas
                    params={params}
                    photoImage={photoImage}
                    videoUrl={videoUrl}
                    loopWindow={loopWindow}
                    onContrastSample={handleContrastSample}
                  />

                  {/* Ultra-Simple 1-Click Action Bar */}
                  <div className="glass-panel rounded-2xl p-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                      <input
                        ref={quickVideoInputRef}
                        type="file"
                        accept="video/mp4,video/webm"
                        className="hidden"
                        onChange={handleQuickVideoChange}
                      />
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => quickVideoInputRef.current?.click()}
                        className="flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/[0.06] px-4 py-3 text-xs font-semibold text-white transition hover:bg-white/15 sm:text-sm"
                      >
                        <Upload className="h-4 w-4 text-sky-300" />
                        {videoName && params.sourceMode === 'video' ? videoName : 'Upload Video'}
                      </button>

                      {isConnected ? (
                        <div className="grid flex-1 grid-cols-1 gap-2.5 sm:grid-cols-2">
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => void handleKeepWallpaper()}
                            className="flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-[#04130D] transition hover:bg-emerald-400 disabled:opacity-60"
                          >
                            {actionBusy ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <CheckCircle2 className="h-4 w-4" />
                            )}
                            Keep Wallpaper
                          </button>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => void handleDeleteWallpaper()}
                            className="flex items-center justify-center gap-2 rounded-xl border border-rose-400/50 bg-rose-500/15 px-5 py-3 text-sm font-bold text-rose-200 transition hover:bg-rose-500/25 disabled:opacity-60"
                          >
                            <Trash2 className="h-4 w-4" />
                            Delete Wallpaper
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-1 flex-col gap-2 sm:flex-row">
                          <button
                            type="button"
                            onClick={() => handleOneClickDownload(detectedOs)}
                            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-violet-500 px-5 py-3 text-sm font-bold text-white shadow-cyan-glow transition hover:brightness-110"
                          >
                            <Download className="h-4 w-4" />
                            {detectedOs === 'mac' ? 'Download for Mac (.dmg)' : 'Download for Windows (.exe)'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOneClickDownload(detectedOs === 'mac' ? 'windows' : 'mac')}
                            className="flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/[0.06] px-4 py-3 text-xs font-semibold text-white transition hover:bg-white/15 sm:text-sm"
                          >
                            <Download className="h-4 w-4 text-sky-300" />
                            {detectedOs === 'mac' ? 'Windows (.exe)' : 'Mac (.dmg)'}
                          </button>
                        </div>
                      )}
                    </div>

                    {actionMsg ? (
                      <div
                        className={`mt-3 rounded-xl border px-3 py-2 text-xs ${
                          actionKind === 'ok'
                            ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200'
                            : 'border-rose-400/35 bg-rose-500/10 text-rose-200'
                        }`}
                      >
                        {actionMsg}
                      </div>
                    ) : (
                      <p className="mt-2.5 text-[11px] text-slate-400">
                        {isConnected
                          ? 'Click Keep Wallpaper to save it on your Desktop, Lock Screen (visible before password) & Startup — then close this site anytime.'
                          : 'Download LumenWall.exe (Windows) or LumenWall.dmg (Mac) once and open it — no coding or terminal. After that, Keep & Delete work directly in 1 click.'}
                      </p>
                    )}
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
              onKeepVideo={() => void handleKeepWallpaper()}
              onResetToShader={() => {
                updateParams({ sourceMode: 'shader' });
                setActiveTab('studio');
              }}
              frames={frames}
              loopWindow={loopWindow}
              activeVideoName={videoName}
              activePhotoName={photoName}
              sourceMode={params.sourceMode}
              isConnected={isConnected}
              isBusy={actionBusy}
            />
          )}

          {activeTab === 'marketplace' && (
            <MarketplaceSection
              onLoadPack={handleLoadPack}
              onKeepPack={(overrides) => void handleKeepPack(overrides)}
              isConnected={isConnected}
            />
          )}
        </main>

        <footer className="mt-10 border-t border-white/10 px-4 py-5 text-center text-xs text-slate-400 sm:px-6">
          <div className="mx-auto flex max-w-[1440px] flex-col items-center justify-between gap-2 sm:flex-row">
            <span>
              <strong className="font-display text-slate-200">LumenWall</strong> — Free Live Wallpaper for Windows &amp; macOS
            </span>
            <span className="font-mono-tech text-[11px]">
              100% Free • Windows (.exe) &amp; macOS (.dmg) • Eco Mode
            </span>
          </div>
        </footer>
      </div>

      <DesktopConnectModal
        open={connectOpen}
        onClose={() => setConnectOpen(false)}
        bridgeHealth={bridgeHealth}
        onHealthUpdate={setBridgeHealth}
        onKeep={() => handleKeepWallpaper()}
        onDelete={handleDeleteWallpaper}
        isBusy={actionBusy}
        statusMsg={actionMsg}
        statusKind={actionKind}
      />
    </div>
  );
}

export default App;

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  Github,
  Globe,
  Loader2,
  Mail,
  Trash2,
  Upload,
} from 'lucide-react';
import { DEFAULT_STUDIO_PARAMS } from './data/presets';
import type { BridgeHealth, ContrastReport, StudioParams } from './types/studio';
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
import { Navbar } from './components/Navbar';
import { StudioCanvas } from './components/StudioCanvas';
import { ControlPanel } from './components/ControlPanel';
import { LoopOptimizerPanel } from './components/LoopOptimizerPanel';
import { MarketplaceSection } from './components/MarketplaceSection';
import { DesktopConnectModal } from './components/DesktopConnectModal';
import {
  CapabilityEmblem,
  CloudCluster,
  ClosingWorldCharacter,
  HeroPlayWorldScene,
  MonumentalFooterWordmark,
  OutcomePanoramaScene,
  PosterStickerPrism,
  PosterStickerSun,
  StepFaceEmblem,
} from './components/PlayWorldArt';

const HERO_SLIDES = [
  {
    bg: '#fff2b7',
    cardBg: '#fd4401',
    title: 'Your Screen Comes Alive',
    tag: 'Windows & Mac • Free',
    body: 'Turn any video, photo, or live glass scene into your real desktop and lock screen wallpaper.',
  },
  {
    bg: '#a7eb98',
    cardBg: '#2668fd',
    title: 'Play Full Videos Straight',
    tag: 'Zero Trimming • Instant',
    body: 'Upload your own .mp4 or .webm and watch it glide right behind your icons from start to finish.',
  },
  {
    bg: '#fff2b7',
    cardBg: '#00b351',
    title: 'Keep It Or Delete Anytime',
    tag: 'Eco Mode • 0% Idle Load',
    body: 'Stays alive after you close the browser. Auto-pauses when covered so your battery stays happy.',
  },
];

const FEATURE_DECK: Array<{
  id: string;
  title: string;
  body: string;
  bg: string;
  text: string;
  titleColor: string;
  rotate: string;
  emblem: 'video' | 'lock' | 'eco' | 'free';
}> = [
  {
    id: 'video',
    title: 'Straight Full Videos',
    body: 'Drop any .mp4 or .webm up to 80 MB. No slicing or looping tricks — your whole clip runs behind your icons.',
    bg: '#fd4401',
    text: '#ffffff',
    titleColor: '#fff2b7',
    rotate: '-rotate-3',
    emblem: 'video',
  },
  {
    id: 'lock',
    title: 'Desktop & Lock Screen',
    body: 'Shows your wallpaper right when you press the power button, then animates smoothly once you sign in.',
    bg: '#2668fd',
    text: '#ffffff',
    titleColor: '#fff2b7',
    rotate: 'rotate-2',
    emblem: 'lock',
  },
  {
    id: 'eco',
    title: 'Feather-Light Eco Mode',
    body: 'Auto-pauses when any app is fullscreen or maximized and slows gently on battery for near-zero load.',
    bg: '#00b351',
    text: '#ffffff',
    titleColor: '#a7eb98',
    rotate: '-rotate-2',
    emblem: 'eco',
  },
  {
    id: 'free',
    title: '100% Free Forever',
    body: 'Every wallpaper, video upload, and desktop app is free. No sign-ups, no paywalls, no PowerShell.',
    bg: '#ffffff',
    text: '#000000',
    titleColor: '#fd4401',
    rotate: 'rotate-3',
    emblem: 'free',
  },
];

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
  const [connectOpen, setConnectOpen] = useState(false);
  const [contrast, setContrast] = useState<ContrastReport | null>(null);
  const [bridgeHealth, setBridgeHealth] = useState<BridgeHealth | null>(null);
  const [slideIdx, setSlideIdx] = useState(0);
  const [activeCardIdx, setActiveCardIdx] = useState(0);

  const [photoImage, setPhotoImage] = useState<HTMLImageElement | null>(null);
  const [photoName, setPhotoName] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoName, setVideoName] = useState<string | null>(null);

  const [actionBusy, setActionBusy] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionKind, setActionKind] = useState<'ok' | 'err'>('ok');
  const [waitingAfterDownload, setWaitingAfterDownload] = useState(false);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://lumenwall-studio.vercel.app';
  const detectedOs = useMemo(() => detectPlatform(), []);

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

  useEffect(() => {
    if (initial.isWallpaperMode) return;
    void refreshBridge();
    const onFocus = () => void refreshBridge();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [initial.isWallpaperMode, refreshBridge]);

  useEffect(() => {
    if (!waitingAfterDownload || bridgeHealth?.connected) return;
    const id = window.setInterval(() => void refreshBridge(), 3000);
    return () => window.clearInterval(id);
  }, [waitingAfterDownload, bridgeHealth?.connected, refreshBridge]);

  const handleVideoLoaded = useCallback(
    async (nextUrl: string, file: File) => {
      setVideoUrl((prev) => {
        if (prev && prev !== nextUrl) URL.revokeObjectURL(prev);
        return nextUrl;
      });
      setVideoFile(file);
      setVideoName(file.name);
      const nextParams = sanitizeStudioParams({ ...params, sourceMode: 'video' }, params);
      setParams(nextParams);

      if (bridgeHealth?.connected) {
        setActionBusy(true);
        setActionKind('ok');
        setActionMsg(`Setting "${file.name}" straight as your live wallpaper…`);
        try {
          const res = await keepVideoWallpaper(file, nextParams);
          setActionKind(res.ok ? 'ok' : 'err');
          setActionMsg(res.message);
          await refreshBridge();
        } finally {
          setActionBusy(false);
        }
      } else {
        setActionKind('ok');
        setActionMsg(
          `Full video "${file.name}" loaded! Open LumenWall to set it straight as your wallpaper.`
        );
      }
      document.getElementById('studio')?.scrollIntoView({ behavior: 'smooth' });
    },
    [params, bridgeHealth?.connected, refreshBridge]
  );

  const handleQuickVideoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size <= 0 || file.size > 80 * 1024 * 1024) {
      setActionKind('err');
      setActionMsg('Video must be under 80 MB (.mp4 or .webm).');
      e.target.value = '';
      return;
    }
    void handleVideoLoaded(URL.createObjectURL(file), file);
    e.target.value = '';
  };

  const handlePhotoLoaded = useCallback(
    (img: HTMLImageElement, fileName: string) => {
      setPhotoImage(img);
      setPhotoName(fileName);
      updateParams({ sourceMode: 'photo' });
      document.getElementById('studio')?.scrollIntoView({ behavior: 'smooth' });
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
      document.getElementById('studio')?.scrollIntoView({ behavior: 'smooth' });
    },
    [updateParams]
  );

  const handleKeepPack = useCallback(
    async (overrides: Partial<StudioParams>) => {
      const next = sanitizeStudioParams({ ...params, ...overrides, sourceMode: 'shader' }, params);
      setParams(next);
      document.getElementById('studio')?.scrollIntoView({ behavior: 'smooth' });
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

  // Chromeless fullscreen player route for local companion bridge
  if (initial.isWallpaperMode) {
    return (
      <StudioCanvas
        params={{ ...params, showDesktopOverlay: false, showClockHud: false }}
        photoImage={null}
        videoUrl={null}
        onContrastSample={() => {}}
        fullscreenPlayer
      />
    );
  }

  const isConnected = Boolean(bridgeHealth?.connected);
  const slide = HERO_SLIDES[slideIdx];

  return (
    <div className="min-h-screen w-full overflow-x-clip bg-[#f3efe0] text-black">
      <Navbar onOpenConnect={() => setConnectOpen(true)} bridgeHealth={bridgeHealth} />

      {/* CHAPTER 1: Illustrated World Opening (Butter Stage) */}
      <section
        id="hero"
        className="relative flex min-h-[860px] w-full flex-col justify-end overflow-x-clip pt-24 transition-colors duration-1000 ease-in-out sm:min-h-[920px]"
        style={{ backgroundColor: slide.bg }}
      >
        <div className="relative mx-auto w-full max-w-[1440px]">
          <HeroPlayWorldScene variant={slideIdx} />
        </div>

        {/* Centered Orange-Red Introduction Card (~435px wide) bracketed by circular arrows */}
        <div className="relative z-10 mx-auto -mt-12 flex w-full max-w-[1440px] items-center justify-center px-4 pb-16 sm:-mt-20 sm:justify-between sm:px-[47.6px] sm:pb-20">
          <button
            type="button"
            onClick={() => setSlideIdx((i) => (i + HERO_SLIDES.length - 1) % HERO_SLIDES.length)}
            aria-label="Previous highlight"
            className="hidden h-[55px] w-[55px] shrink-0 items-center justify-center rounded-full bg-white text-[#2668fd] transition hover:-translate-y-0.5 sm:inline-flex"
          >
            <ArrowLeft className="h-6 w-6" />
          </button>

          <div
            className="flex w-full max-w-[435px] flex-col items-center rounded-[23.8px] px-7 py-10 text-center transition-colors duration-700 sm:px-[47.6px] sm:py-[42.7px]"
            style={{ backgroundColor: slide.cardBg }}
          >
            <h1 className="type-manifesto text-[#fff2b7]">{slide.title}</h1>
            <span className="lw-tag mt-5">{slide.tag}</span>
            <p className="type-body mt-5 text-white">{slide.body}</p>
            <a
              href="#studio"
              aria-label="Scroll to live studio"
              className="mt-7 inline-flex h-[52px] w-[52px] items-center justify-center rounded-full border-2 border-white text-white transition hover:bg-white hover:text-black"
            >
              <ArrowDown className="h-5 w-5" />
            </a>
          </div>

          <button
            type="button"
            onClick={() => setSlideIdx((i) => (i + 1) % HERO_SLIDES.length)}
            aria-label="Next highlight"
            className="hidden h-[55px] w-[55px] shrink-0 items-center justify-center rounded-full bg-white text-[#2668fd] transition hover:-translate-y-0.5 sm:inline-flex"
          >
            <ArrowRight className="h-6 w-6" />
          </button>
        </div>

        {/* Mobile carousel arrows */}
        <div className="flex justify-center gap-3 pb-10 sm:hidden">
          <button
            type="button"
            onClick={() => setSlideIdx((i) => (i + HERO_SLIDES.length - 1) % HERO_SLIDES.length)}
            aria-label="Previous highlight"
            className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-white text-[#2668fd]"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => setSlideIdx((i) => (i + 1) % HERO_SLIDES.length)}
            aria-label="Next highlight"
            className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-white text-[#2668fd]"
          >
            <ArrowRight className="h-5 w-5" />
          </button>
        </div>
      </section>

      {/* CHAPTER 2: Live Wallpaper Studio inside Inset White Practical Panel */}
      <section
        id="studio"
        className="relative w-full overflow-x-clip pb-20 pt-8 transition-colors duration-1000 ease-in-out sm:pb-28"
        style={{ backgroundColor: slide.bg }}
      >
        <CloudCluster className="cloud-drift-l pointer-events-none absolute -left-16 top-20 hidden w-56 lg:block" />
        <CloudCluster
          flip
          className="cloud-drift-r pointer-events-none absolute -right-16 bottom-12 hidden w-56 lg:block"
        />

        <div className="relative z-10 mx-auto max-w-[1440px] px-4 sm:px-[47.6px]">
          <div className="lw-panel-white space-y-8 p-5 sm:p-8 lg:p-[47.6px]">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <span className="lw-tag bg-[#fff2b7]">Live Studio</span>
                <h2 className="type-heading mt-3 text-black">
                  Pick a living background, or drop in your own video.
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-[4.8px] bg-[#a7eb98] px-2.5 py-1 text-xs font-bold uppercase text-black">
                  {contrast ? `${contrast.overallGrade} ${contrast.overallRatio.toFixed(1)}:1` : 'Checking…'}
                </span>
                <span className="rounded-[4.8px] bg-[#f3efe0] px-2.5 py-1 text-xs font-bold uppercase text-black">
                  Eco Mode
                </span>
              </div>
            </div>

            {/* Workbench Grid */}
            <div className="grid grid-cols-1 gap-[19px] xl:grid-cols-[minmax(0,1fr)_340px]">
              <div className="space-y-4">
                <StudioCanvas
                  params={params}
                  photoImage={photoImage}
                  videoUrl={videoUrl}
                  onContrastSample={handleContrastSample}
                />

                {/* Toy-piece Primary Action Bar */}
                <div className="rounded-[23.8px] bg-[#f3efe0] p-4 sm:p-5">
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
                      className="lw-pill lw-pill-yellow"
                    >
                      <Upload className="h-4 w-4" />
                      <span className="max-w-[160px] truncate">
                        {videoName && params.sourceMode === 'video' ? videoName : 'Upload Video'}
                      </span>
                    </button>

                    {isConnected ? (
                      <div className="grid flex-1 grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void handleKeepWallpaper()}
                          className="lw-pill lw-pill-green w-full"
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
                          className="lw-pill lw-pill-orange w-full"
                        >
                          <Trash2 className="h-4 w-4" />
                          Delete Wallpaper
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-1 flex-col gap-2.5 sm:flex-row">
                        <button
                          type="button"
                          onClick={() => handleOneClickDownload(detectedOs)}
                          className="lw-pill lw-pill-blue flex-1"
                        >
                          <Download className="h-4 w-4" />
                          {detectedOs === 'mac' ? 'Mac (.dmg)' : 'Windows (.exe)'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOneClickDownload(detectedOs === 'mac' ? 'windows' : 'mac')}
                          className="lw-pill lw-pill-white"
                        >
                          <Download className="h-4 w-4 text-[#2668fd]" />
                          {detectedOs === 'mac' ? 'Windows (.exe)' : 'Mac (.dmg)'}
                        </button>
                      </div>
                    )}
                  </div>

                  {actionMsg ? (
                    <div
                      className={`mt-3 rounded-[14px] px-4 py-2.5 text-sm font-bold text-black ${
                        actionKind === 'ok' ? 'bg-[#a7eb98]' : 'bg-[#ffcccd]'
                      }`}
                    >
                      {actionMsg}
                    </div>
                  ) : (
                    <p className="mt-3 text-sm font-medium text-black/75">
                      {isConnected
                        ? 'Click Keep Wallpaper to save it on your Desktop, Lock Screen & Startup — then close this site anytime.'
                        : 'Download the app once (Windows .exe or Mac .dmg) — no coding or PowerShell. Then Keep & Delete work in one click.'}
                    </p>
                  )}
                </div>

                {/* Inline Full Video & Photo Upload Cards */}
                <LoopOptimizerPanel
                  onVideoLoaded={(url, file) => void handleVideoLoaded(url, file)}
                  onPhotoLoaded={handlePhotoLoaded}
                  onKeepVideo={() => void handleKeepWallpaper()}
                  onResetToShader={() => updateParams({ sourceMode: 'shader' })}
                  activeVideoName={videoName}
                  activePhotoName={photoName}
                  sourceMode={params.sourceMode}
                  isConnected={isConnected}
                  isBusy={actionBusy}
                />
              </div>

              <ControlPanel
                params={params}
                onChange={updateParams}
                contrast={contrast}
                photoImage={photoImage}
              />
            </div>
          </div>
        </div>
      </section>

      {/* CHAPTER 3: Shuffled Capability Deck (Butter Stage) */}
      <section className="relative w-full overflow-x-clip bg-[#fff2b7] py-20 sm:py-28">
        <CloudCluster className="cloud-drift-l pointer-events-none absolute -left-20 top-10 hidden w-48 sm:block lg:w-64" />
        <CloudCluster
          flip
          className="cloud-drift-r pointer-events-none absolute -right-20 bottom-10 hidden w-48 sm:block lg:w-64"
        />

        <div className="relative z-10 mx-auto max-w-[1440px] px-4 sm:px-[47.6px]">
          <div className="mb-12 text-center">
            <span className="lw-tag">Made For Everyday Laptops</span>
            <h2 className="type-manifesto mx-auto mt-4 max-w-[780px] text-[#fd4401]">
              Playful on screen. Gentle on battery.
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURE_DECK.map((card, i) => {
              const isFront = activeCardIdx === i;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setActiveCardIdx(i)}
                  className={`lw-feature-card flex min-h-[380px] flex-col items-center justify-between px-8 py-[52px] text-center transition-transform duration-300 sm:px-[38px] ${
                    isFront ? 'z-10 -translate-y-3 rotate-0 scale-[1.03]' : `${card.rotate} hover:-translate-y-2 hover:rotate-0`
                  }`}
                  style={{ backgroundColor: card.bg, color: card.text }}
                >
                  <h3 className="type-heading" style={{ color: card.titleColor }}>
                    {card.title}
                  </h3>
                  <CapabilityEmblem kind={card.emblem} />
                  <p className="type-body">{card.body}</p>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* CHAPTER 4: Manifesto + Giant Blue Word Sculpture + Illustrated Panorama */}
      <section className="relative w-full overflow-x-clip bg-[#fff2b7] pt-10">
        <div className="mx-auto max-w-[895px] px-4 text-center">
          <p className="type-manifesto text-[#fd4401]">
            We turn boring static desktops into cheerful, living worlds — built to stay light, quiet, and yours every time you open your laptop.
          </p>
          <div className="mt-8">
            <button
              type="button"
              onClick={() => setConnectOpen(true)}
              className="lw-pill lw-pill-yellow"
            >
              Get Started Free
            </button>
          </div>
        </div>

        {/* Giant Blue Word Sculpture bleeding gently into the panorama without clipping */}
        <div className="relative z-10 mt-8 flex items-baseline justify-center px-4 whitespace-nowrap sm:px-8">
          <span className="type-word-sculpture -mb-[0.1em] inline-block -rotate-2 text-[#2668fd]">
            live
          </span>
          <span className="type-word-sculpture -mb-[0.14em] ml-[0.1em] inline-block rotate-2 text-[#2668fd]">
            play
          </span>
        </div>

        <OutcomePanoramaScene />
      </section>

      {/* CHAPTER 5: Towering Editorial Stack + Free Wallpapers Gallery (Cream Canvas) */}
      <section id="wallpapers" className="relative w-full overflow-x-clip bg-[#f3efe0] py-20 sm:py-28">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-[47.6px]">
          <div className="mb-16 grid grid-cols-1 items-end gap-10 lg:grid-cols-12 lg:gap-[19px]">
            <div className="relative lg:col-span-7">
              <PosterStickerSun className="pointer-events-none absolute right-2 top-0 z-10 hidden w-20 -rotate-12 sm:block md:right-6 md:w-28" />
              <PosterStickerPrism className="pointer-events-none absolute bottom-4 right-2 z-10 hidden w-20 rotate-12 sm:block md:right-8 md:w-28" />
              <h2 className="type-display text-[#fd4401]">
                Every
                <br />
                Scene
                <br />
                Is Free
              </h2>
            </div>

            <div className="flex flex-col items-start gap-6 lg:col-span-4 lg:col-start-9">
              <p className="type-body text-black">
                Pick any glass wallpaper below to preview it live in the Studio — or upload your own full-length video with zero fees, zero accounts, and zero clutter.
              </p>
              <a href="#studio" className="lw-pill lw-pill-blue">
                Open Live Studio
              </a>
            </div>
          </div>

          <MarketplaceSection
            onLoadPack={handleLoadPack}
            onKeepPack={(overrides) => void handleKeepPack(overrides)}
            isConnected={isConnected}
          />
        </div>
      </section>

      {/* CHAPTER 6: Practical Reassurance Panel (White Inset Panel on Cream Canvas) */}
      <section id="how-it-works" className="w-full bg-[#f3efe0] pb-24 sm:pb-32">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-[47.6px]">
          <div className="lw-panel-white grid grid-cols-1 gap-12 px-6 py-16 sm:px-[47.6px] lg:grid-cols-2 lg:gap-[57.1px] lg:py-[119px]">
            <div className="flex flex-col items-start justify-center">
              <span className="lw-tag mb-4 bg-[#fff2b7]">Easy Setup</span>
              <h2 className="type-heading max-w-[440px] text-black">
                We know setting up desktop apps can feel annoying, so we made it take one click.
              </h2>
              <div className="mt-[38.1px] flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => handleOneClickDownload(detectedOs)}
                  className="lw-pill lw-pill-blue"
                >
                  <Download className="h-4 w-4" />
                  {detectedOs === 'mac' ? 'Download Mac (.dmg)' : 'Download Windows (.exe)'}
                </button>
                <button
                  type="button"
                  onClick={() => handleOneClickDownload(detectedOs === 'mac' ? 'windows' : 'mac')}
                  className="lw-pill lw-pill-cream"
                >
                  {detectedOs === 'mac' ? 'Windows (.exe)' : 'Mac (.dmg)'}
                </button>
              </div>
            </div>

            <div className="space-y-8">
              <div className="flex items-start gap-5">
                <StepFaceEmblem step={1} />
                <div>
                  <h3 className="type-heading-small text-black">Download once</h3>
                  <p className="type-body mt-1 text-black/80">
                    Grab LumenWall.exe on Windows or LumenWall.dmg on Mac and open it. No PowerShell, no coding, no confusing wizard.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-5">
                <StepFaceEmblem step={2} />
                <div>
                  <h3 className="type-heading-small text-black">Choose your look</h3>
                  <p className="type-body mt-1 text-black/80">
                    Pick a free glass wallpaper or drop in your own video file. It plays straight from start to finish behind your icons.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-5">
                <StepFaceEmblem step={3} />
                <div>
                  <h3 className="type-heading-small text-black">Keep or delete anytime</h3>
                  <p className="type-body mt-1 text-black/80">
                    Click Keep to save it on your Desktop, Lock Screen &amp; Startup. Click Delete to bring back your original wallpaper in one second.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* CHAPTER 7: Green Closing World + Monumental White Footer Panel */}
      <footer className="relative w-full overflow-x-clip bg-[#00b351] pt-20 pb-[47.6px] sm:pt-28">
        <CloudCluster className="cloud-drift-l pointer-events-none absolute -left-24 top-10 hidden w-48 md:block lg:-left-16 lg:top-16 lg:w-72" />
        <CloudCluster
          flip
          className="cloud-drift-r pointer-events-none absolute -right-24 top-24 hidden w-48 md:block lg:-right-16 lg:top-28 lg:w-72"
        />

        <div className="relative z-10 mx-auto max-w-[1440px] px-4 text-center sm:px-[47.6px]">
          <p className="type-heading-small text-white">Ready to brighten every unlock?</p>
          <h2 className="type-display mt-[38px] text-[#a7eb98] sm:mt-[57.1px]">
            Make It
            <br />
            Yours
          </h2>
          <div className="mt-10 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => handleOneClickDownload(detectedOs)}
              className="lw-pill lw-pill-yellow"
            >
              <Download className="h-4 w-4" />
              {detectedOs === 'mac' ? 'Get Mac (.dmg)' : 'Get Windows (.exe)'}
            </button>
            <a href="#studio" className="lw-pill lw-pill-white">
              Try Live Studio
            </a>
          </div>

          <div className="mt-12 sm:mt-16">
            <ClosingWorldCharacter />
          </div>
        </div>

        {/* Monumental Inset White Footer Panel */}
        <div className="relative z-10 mx-auto max-w-[1440px] px-4 sm:px-[47.6px]">
          <div className="lw-panel-white grid min-h-[460px] grid-cols-1 gap-10 p-7 sm:min-h-[620px] sm:grid-cols-12 sm:gap-[19px] sm:p-[47.6px]">
            {/* Two compact link columns at upper left */}
            <div className="flex flex-col gap-2.5 sm:col-span-2">
              <a href="#studio" className="type-body text-black hover:underline">
                Live Studio
              </a>
              <a href="#upload" className="type-body text-black hover:underline">
                Upload Video
              </a>
              <a href="#wallpapers" className="type-body text-black hover:underline">
                Free Wallpapers
              </a>
              <a href="#how-it-works" className="type-body text-black hover:underline">
                How it works
              </a>
            </div>
            <div className="flex flex-col gap-2.5 sm:col-span-3">
              <button
                type="button"
                onClick={() => handleOneClickDownload('windows')}
                className="type-body w-fit text-left text-black hover:underline"
              >
                Windows (.exe)
              </button>
              <button
                type="button"
                onClick={() => handleOneClickDownload('mac')}
                className="type-body w-fit text-left text-black hover:underline"
              >
                Mac (.dmg)
              </button>
              <button
                type="button"
                onClick={() => setConnectOpen(true)}
                className="type-body w-fit text-left text-black hover:underline"
              >
                Keep / Delete
              </button>
            </div>

            {/* Social Pink Circles + Blue Conversion Pill at upper right */}
            <div className="flex flex-wrap items-start gap-2.5 sm:col-span-7 sm:justify-end">
              <div className="flex items-center gap-1.5">
                <a
                  href="https://github.com/mylifeastanmay-hub/lumenwall-studio"
                  target="_blank"
                  rel="noreferrer"
                  aria-label="LumenWall GitHub"
                  className="inline-flex h-[55px] w-[55px] items-center justify-center rounded-full bg-[#ffcccd] text-[#2668fd] transition hover:-translate-y-0.5"
                >
                  <Github className="h-5 w-5" />
                </a>
                <a
                  href="https://lumenwall-studio.vercel.app"
                  aria-label="LumenWall Website"
                  className="inline-flex h-[55px] w-[55px] items-center justify-center rounded-full bg-[#ffcccd] text-[#2668fd] transition hover:-translate-y-0.5"
                >
                  <Globe className="h-5 w-5" />
                </a>
                <button
                  type="button"
                  onClick={() => setConnectOpen(true)}
                  aria-label="Manage LumenWall"
                  className="inline-flex h-[55px] w-[55px] items-center justify-center rounded-full bg-[#ffcccd] text-[#2668fd] transition hover:-translate-y-0.5"
                >
                  <Mail className="h-5 w-5" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => setConnectOpen(true)}
                className="lw-pill lw-pill-blue"
              >
                {isConnected ? 'Keep / Delete' : 'Get Free App'}
              </button>
            </div>

            {/* Generous open middle + Oversized lower-left identity */}
            <div className="flex items-end pt-12 sm:col-span-9 sm:pt-28">
              <MonumentalFooterWordmark />
            </div>

            <div className="flex flex-wrap items-end gap-4 text-xs font-medium text-black sm:col-span-3 sm:justify-end">
              <a
                href="https://github.com/mylifeastanmay-hub/lumenwall-studio/releases/tag/v4.0.0"
                target="_blank"
                rel="noreferrer"
                className="underline"
              >
                Release v4.0
              </a>
              <span className="underline">100% Free</span>
              <span>© {new Date().getFullYear()} LumenWall</span>
            </div>
          </div>
        </div>
      </footer>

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

import { useEffect, useRef, useState } from 'react';
import {
  Clock,
  Folder,
  Globe,
  HardDrive,
  Monitor,
  Pause,
  Play,
  Repeat,
  Search,
  Terminal,
  Trash2,
  Wifi,
  BatteryCharging,
  Volume2,
} from 'lucide-react';
import type { ContrastReport, LoopWindowResult, StudioParams } from '../types/studio';
import { LumenWallRenderer } from '../lib/webglStudio';
import { sampleCanvasContrast } from '../lib/contrastAnalyzer';

interface StudioCanvasProps {
  params: StudioParams;
  photoImage: HTMLImageElement | null;
  videoUrl: string | null;
  loopWindow: LoopWindowResult | null;
  onContrastSample: (report: ContrastReport) => void;
  fullscreenPlayer?: boolean;
}

const DESKTOP_ICONS = [
  { label: 'This PC', icon: HardDrive, accent: 'text-sky-300' },
  { label: 'Projects', icon: Folder, accent: 'text-amber-300' },
  { label: 'Terminal', icon: Terminal, accent: 'text-emerald-300' },
  { label: 'Browser', icon: Globe, accent: 'text-violet-300' },
  { label: 'Recycle Bin', icon: Trash2, accent: 'text-slate-300' },
];

export function StudioCanvas({
  params,
  photoImage,
  videoUrl,
  loopWindow,
  onContrastSample,
  fullscreenPlayer = false,
}: StudioCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const rendererRef = useRef<LumenWallRenderer | null>(null);
  const videoSampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoUrlRef = useRef<string | null>(videoUrl);
  const paramsRef = useRef<StudioParams>(params);
  const mouseRef = useRef({ x: 0, y: 0, tx: 0, ty: 0 });
  const playingRef = useRef(true);
  const sampleTimerRef = useRef(0);

  const [isPlaying, setIsPlaying] = useState(true);
  const [backend, setBackend] = useState<'webgl2' | 'canvas2d'>('webgl2');
  const [fps, setFps] = useState(60);
  const [phaseReadout, setPhaseReadout] = useState(0);
  const [clockText, setClockText] = useState(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  );
  const [dateText, setDateText] = useState(() =>
    new Date().toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })
  );

  useEffect(() => {
    paramsRef.current = params;
  }, [params]);

  useEffect(() => {
    videoUrlRef.current = videoUrl;
  }, [videoUrl]);

  useEffect(() => {
    playingRef.current = isPlaying;
    const vid = videoRef.current;
    if (vid) {
      if (isPlaying) {
        vid.play().catch(() => {});
      } else {
        vid.pause();
      }
    }
  }, [isPlaying]);

  useEffect(() => {
    const id = window.setInterval(() => {
      const now = new Date();
      setClockText(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      setDateText(now.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }));
    }, 15_000);
    return () => window.clearInterval(id);
  }, []);

  // Upload static photo texture when changed
  useEffect(() => {
    rendererRef.current?.setPhoto(photoImage);
  }, [photoImage]);

  // Enforce optimal loop window during video playback
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || params.sourceMode !== 'video' || !videoUrl) return;
    const onTimeUpdate = () => {
      if (!loopWindow) return;
      if (vid.currentTime >= loopWindow.endSec || vid.currentTime < loopWindow.startSec - 0.1) {
        vid.currentTime = loopWindow.startSec;
      }
    };
    vid.addEventListener('timeupdate', onTimeUpdate);
    return () => vid.removeEventListener('timeupdate', onTimeUpdate);
  }, [loopWindow, params.sourceMode, videoUrl]);

  // Main WebGL2 render loop + cleanup on unmount
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const renderer = new LumenWallRenderer(canvas);
    rendererRef.current = renderer;
    setBackend(renderer.getBackend());

    const handleResize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      renderer.resize(rect.width * dpr, rect.height * dpr);
    };
    handleResize();

    const ro = new ResizeObserver(handleResize);
    ro.observe(container);

    let rafId = 0;
    let phase = 0;
    let lastTs = performance.now();
    let frameCount = 0;
    let fpsWindowStart = lastTs;

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;

      const p = paramsRef.current;
      if (playingRef.current) {
        const effectivePeriod = Math.max(2, p.loopPeriod / Math.max(0.25, p.refractionSpeed));
        phase = (phase + dt / effectivePeriod) % 1;
      }

      // Smooth damped mouse parallax
      const m = mouseRef.current;
      m.x += (m.tx - m.x) * Math.min(1, dt * 6);
      m.y += (m.ty - m.y) * Math.min(1, dt * 6);

      if (p.sourceMode !== 'video' || !videoUrlRef.current) {
        renderer.render(p, phase, m.x, m.y);
      }

      // FPS counter
      frameCount += 1;
      if (now - fpsWindowStart >= 600) {
        const measuredFps = Math.round((frameCount * 1000) / (now - fpsWindowStart));
        setFps(measuredFps);
        setPhaseReadout(phase);
        frameCount = 0;
        fpsWindowStart = now;
      }

      // Periodic WCAG contrast sampling (~every 700ms)
      if (!fullscreenPlayer && now - sampleTimerRef.current >= 700) {
        sampleTimerRef.current = now;
        const vid = videoRef.current;
        if (p.sourceMode === 'video' && vid && vid.readyState >= 2) {
          if (!videoSampleCanvasRef.current) {
            const sc = document.createElement('canvas');
            sc.width = 160;
            sc.height = 90;
            videoSampleCanvasRef.current = sc;
          }
          const sampleCanvas = videoSampleCanvasRef.current;
          const ctx = sampleCanvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(vid, 0, 0, 160, 90);
            if (p.scrimOpacity > 0) {
              ctx.fillStyle = `rgba(7,9,15,${p.scrimOpacity})`;
              ctx.fillRect(0, 0, 160, 90);
            }
            const report = sampleCanvasContrast(sampleCanvas, p.scrimOpacity);
            if (report) onContrastSample(report);
          }
        } else {
          const report = sampleCanvasContrast(canvas, p.scrimOpacity);
          if (report) onContrastSample(report);
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.dispose();
      rendererRef.current = null;
    };
  }, [fullscreenPlayer, onContrastSample]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ny = -(((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1);
    mouseRef.current.tx = Math.max(-1, Math.min(1, nx));
    mouseRef.current.ty = Math.max(-1, Math.min(1, ny));
  };

  const handlePointerLeave = () => {
    mouseRef.current.tx = 0;
    mouseRef.current.ty = 0;
  };

  const showVideo = params.sourceMode === 'video' && Boolean(videoUrl);

  return (
    <div
      ref={containerRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={
        fullscreenPlayer
          ? 'fixed inset-0 h-screen w-screen overflow-hidden bg-[#07090F]'
          : 'glass-panel relative aspect-video w-full overflow-hidden rounded-2xl bg-[#07090F]'
      }
    >
      {/* Live WebGL2 / Fallback 2D Canvas */}
      <canvas
        ref={canvasRef}
        className={`h-full w-full object-cover ${showVideo ? 'hidden' : 'block'}`}
      />

      {/* Live Uploaded Video Preview */}
      {showVideo && videoUrl && (
        <>
          <video
            ref={videoRef}
            src={videoUrl}
            autoPlay
            loop
            muted
            playsInline
            className="h-full w-full object-cover"
          />
          <div
            className="pointer-events-none absolute inset-0"
            style={{ backgroundColor: `rgba(7, 9, 15, ${params.scrimOpacity})` }}
          />
        </>
      )}

      {/* Optional Glass Clock HUD Widget */}
      {params.showClockHud && !fullscreenPlayer && (
        <div className="pointer-events-none absolute right-3 top-3 rounded-2xl border border-white/15 bg-[#07090F]/45 px-3.5 py-2 text-right backdrop-blur-xl sm:right-5 sm:top-5 sm:px-4 sm:py-2.5">
          <div className="font-display text-lg font-bold tracking-tight text-white sm:text-2xl">
            {clockText}
          </div>
          <div className="font-mono-tech text-[10px] uppercase tracking-wider text-sky-200/80">
            {dateText}
          </div>
        </div>
      )}

      {/* Toggleable Realistic Windows 11 Desktop Overlay */}
      {params.showDesktopOverlay && !fullscreenPlayer && (
        <>
          {/* Left desktop icon column */}
          <div className="pointer-events-none absolute left-2.5 top-3 flex flex-col gap-2 sm:left-4 sm:top-4 sm:gap-3">
            {DESKTOP_ICONS.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.label} className="flex w-12 flex-col items-center gap-0.5 sm:w-14 sm:gap-1">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/15 bg-white/10 backdrop-blur-md sm:h-8 sm:w-8">
                    <Icon className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${item.accent}`} />
                  </div>
                  <span className="max-w-full truncate text-center text-[9px] font-medium text-[#F8FAFC] drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] sm:text-[10px]">
                    {item.label}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Bottom taskbar safe-zone preview */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex h-8 items-center justify-between border-t border-white/15 bg-[#07090F]/55 px-3 backdrop-blur-xl sm:h-10 sm:px-4">
            <div className="hidden items-center gap-1.5 font-mono-tech text-[10px] text-slate-300 sm:flex">
              <Monitor className="h-3.5 w-3.5 text-sky-300" />
              <span>WorkerW Safe Zone</span>
            </div>
            <div className="mx-auto flex items-center gap-2 sm:mx-0">
              <span className="flex h-5 w-5 items-center justify-center rounded bg-sky-500/30 text-sky-200 sm:h-6 sm:w-6">
                <Search className="h-3 w-3" />
              </span>
              <span className="flex h-5 w-5 items-center justify-center rounded bg-violet-500/30 text-violet-200 sm:h-6 sm:w-6">
                <Folder className="h-3 w-3" />
              </span>
              <span className="flex h-5 w-5 items-center justify-center rounded bg-emerald-500/30 text-emerald-200 sm:h-6 sm:w-6">
                <Terminal className="h-3 w-3" />
              </span>
              <span className="flex h-5 w-5 items-center justify-center rounded bg-white/15 text-white sm:h-6 sm:w-6">
                <Globe className="h-3 w-3" />
              </span>
            </div>
            <div className="hidden items-center gap-2 text-slate-200 sm:flex">
              <Wifi className="h-3 w-3" />
              <Volume2 className="h-3 w-3" />
              <BatteryCharging className="h-3.5 w-3.5 text-emerald-300" />
              <span className="font-mono-tech text-[10px]">{clockText}</span>
            </div>
          </div>
        </>
      )}

      {/* Telemetry HUD bar (studio mode only) */}
      {!fullscreenPlayer && (
        <div
          className={`absolute left-3 flex flex-wrap items-center gap-1.5 ${
            params.showDesktopOverlay ? 'bottom-10 sm:bottom-12' : 'bottom-3'
          }`}
        >
          <button
            type="button"
            onClick={() => setIsPlaying((prev) => !prev)}
            className="glass-pill flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-mono-tech text-[11px] font-medium text-white transition hover:bg-white/15"
            aria-label={isPlaying ? 'Pause preview' : 'Play preview'}
          >
            {isPlaying ? <Pause className="h-3 w-3 text-sky-300" /> : <Play className="h-3 w-3 text-emerald-300" />}
            <span>{isPlaying ? 'LIVE' : 'PAUSED'}</span>
          </button>

          <span className="glass-pill flex items-center gap-1 rounded-lg px-2 py-1 font-mono-tech text-[10px] text-slate-200">
            <Repeat className="h-3 w-3 text-violet-300" />
            {params.sourceMode === 'video' && loopWindow
              ? `${loopWindow.durationSec.toFixed(1)}s MSE`
              : `${params.loopPeriod}s • θ=${Math.round(phaseReadout * 360)}°`}
          </span>

          <span className="glass-pill hidden items-center gap-1 rounded-lg px-2 py-1 font-mono-tech text-[10px] text-slate-200 sm:flex">
            <Clock className="h-3 w-3 text-sky-300" />
            {fps} FPS • {backend === 'webgl2' ? 'WebGL2' : 'Canvas2D'}
          </span>
        </div>
      )}
    </div>
  );
}

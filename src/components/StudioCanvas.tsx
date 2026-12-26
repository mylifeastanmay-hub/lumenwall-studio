import { useEffect, useRef, useState } from 'react';
import {
  BatteryCharging,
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
  Volume2,
  Wifi,
} from 'lucide-react';
import type { ContrastReport, StudioParams } from '../types/studio';
import { LumenWallRenderer } from '../lib/webglStudio';
import { sampleCanvasContrast } from '../lib/contrastAnalyzer';

interface StudioCanvasProps {
  params: StudioParams;
  photoImage: HTMLImageElement | null;
  videoUrl: string | null;
  onContrastSample: (report: ContrastReport) => void;
  fullscreenPlayer?: boolean;
}

const DESKTOP_ICONS = [
  { label: 'This PC', icon: HardDrive, bg: 'bg-[#2668fd]' },
  { label: 'Projects', icon: Folder, bg: 'bg-[#fdcb40]' },
  { label: 'Videos', icon: Terminal, bg: 'bg-[#00b351]' },
  { label: 'Browser', icon: Globe, bg: 'bg-[#fd4401]' },
  { label: 'Trash', icon: Trash2, bg: 'bg-white' },
];

export function StudioCanvas({
  params,
  photoImage,
  videoUrl,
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

  useEffect(() => {
    rendererRef.current?.setPhoto(photoImage);
  }, [photoImage]);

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

      const m = mouseRef.current;
      m.x += (m.tx - m.x) * Math.min(1, dt * 6);
      m.y += (m.ty - m.y) * Math.min(1, dt * 6);

      if (p.sourceMode !== 'video' || !videoUrlRef.current) {
        renderer.render(p, phase, m.x, m.y);
      }

      frameCount += 1;
      if (now - fpsWindowStart >= 600) {
        setFps(Math.round((frameCount * 1000) / (now - fpsWindowStart)));
        frameCount = 0;
        fpsWindowStart = now;
      }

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
          ? 'fixed inset-0 h-screen w-screen overflow-hidden bg-black'
          : 'relative aspect-video w-full overflow-hidden rounded-[23.8px] bg-black'
      }
    >
      <canvas
        ref={canvasRef}
        className={`h-full w-full object-cover ${showVideo ? 'hidden' : 'block'}`}
      />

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

      {params.showClockHud && !fullscreenPlayer && (
        <div className="pointer-events-none absolute right-3 top-3 rounded-[16px] bg-white px-3.5 py-2 text-right text-black sm:right-5 sm:top-5 sm:px-4 sm:py-2.5">
          <div className="font-rounded text-lg font-extrabold leading-none sm:text-2xl">
            {clockText}
          </div>
          <div className="mt-0.5 text-[10px] font-bold uppercase tracking-wider text-[#2668fd]">
            {dateText}
          </div>
        </div>
      )}

      {params.showDesktopOverlay && !fullscreenPlayer && (
        <>
          <div className="pointer-events-none absolute left-2.5 top-3 flex flex-col gap-2 sm:left-4 sm:top-4 sm:gap-2.5">
            {DESKTOP_ICONS.map((item) => {
              const Icon = item.icon;
              const isLight = item.bg === 'bg-white' || item.bg === 'bg-[#fdcb40]';
              return (
                <div
                  key={item.label}
                  className="flex w-12 flex-col items-center gap-0.5 sm:w-14 sm:gap-1"
                >
                  <div
                    className={`flex h-7 w-7 items-center justify-center rounded-[9.5px] sm:h-8 sm:w-8 ${item.bg}`}
                  >
                    <Icon className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${isLight ? 'text-black' : 'text-white'}`} />
                  </div>
                  <span className="max-w-full truncate text-center text-[9px] font-bold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)] sm:text-[10px]">
                    {item.label}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex h-9 items-center justify-between bg-black/75 px-3 sm:h-11 sm:px-4">
            <div className="hidden items-center gap-1.5 text-[11px] font-bold text-white sm:flex">
              <Monitor className="h-3.5 w-3.5 text-[#a7eb98]" />
              <span>Desktop Preview</span>
            </div>
            <div className="mx-auto flex items-center gap-2 sm:mx-0">
              <span className="flex h-6 w-6 items-center justify-center rounded-[6px] bg-[#2668fd] text-white">
                <Search className="h-3 w-3" />
              </span>
              <span className="flex h-6 w-6 items-center justify-center rounded-[6px] bg-[#fdcb40] text-black">
                <Folder className="h-3 w-3" />
              </span>
              <span className="flex h-6 w-6 items-center justify-center rounded-[6px] bg-[#00b351] text-white">
                <Terminal className="h-3 w-3" />
              </span>
              <span className="flex h-6 w-6 items-center justify-center rounded-[6px] bg-[#fd4401] text-white">
                <Globe className="h-3 w-3" />
              </span>
            </div>
            <div className="hidden items-center gap-2 text-white sm:flex">
              <Wifi className="h-3.5 w-3.5" />
              <Volume2 className="h-3.5 w-3.5" />
              <BatteryCharging className="h-3.5 w-3.5 text-[#a7eb98]" />
              <span className="text-[11px] font-bold">{clockText}</span>
            </div>
          </div>
        </>
      )}

      {!fullscreenPlayer && (
        <div
          className={`absolute left-3 flex flex-wrap items-center gap-1.5 ${
            params.showDesktopOverlay ? 'bottom-11 sm:bottom-14' : 'bottom-3'
          }`}
        >
          <button
            type="button"
            onClick={() => setIsPlaying((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-[47.6px] bg-white px-3 py-1.5 text-[11px] font-bold text-black transition hover:bg-[#fdcb40]"
            aria-label={isPlaying ? 'Pause preview' : 'Play preview'}
          >
            {isPlaying ? (
              <Pause className="h-3 w-3 text-[#2668fd]" />
            ) : (
              <Play className="h-3 w-3 text-[#00b351]" />
            )}
            <span>{isPlaying ? 'LIVE' : 'PAUSED'}</span>
          </button>

          <span className="inline-flex items-center gap-1 rounded-[47.6px] bg-white px-3 py-1.5 text-[11px] font-bold text-black">
            <Repeat className="h-3 w-3 text-[#fd4401]" />
            {params.sourceMode === 'video' && videoUrl ? 'Full Video' : `${params.loopPeriod}s`}
          </span>

          <span className="hidden items-center gap-1 rounded-[47.6px] bg-white px-3 py-1.5 text-[11px] font-bold text-black sm:inline-flex">
            <Clock className="h-3 w-3 text-[#2668fd]" />
            {fps} FPS • {backend === 'webgl2' ? 'WebGL2' : 'Canvas2D'}
          </span>
        </div>
      )}
    </div>
  );
}

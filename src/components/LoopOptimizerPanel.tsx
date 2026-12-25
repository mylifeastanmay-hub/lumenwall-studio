import { useRef, useState } from 'react';
import {
  Activity,
  Film,
  Image as ImageIcon,
  Loader2,
  RotateCcw,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { FrameThumbnail, LoopWindowResult } from '../types/studio';
import { analyzeVideoFile, cosineCrossfadeWeights } from '../lib/loopAnalyzer';

interface LoopOptimizerPanelProps {
  onVideoLoaded: (videoUrl: string, result: LoopWindowResult, frames: FrameThumbnail[]) => void;
  onPhotoLoaded: (img: HTMLImageElement, fileName: string) => void;
  onResetToShader: () => void;
  frames: FrameThumbnail[];
  loopWindow: LoopWindowResult | null;
  activePhotoName: string | null;
  sourceMode: 'shader' | 'video' | 'photo';
}

export function LoopOptimizerPanel({
  onVideoLoaded,
  onPhotoLoaded,
  onResetToShader,
  frames,
  loopWindow,
  activePhotoName,
  sourceMode,
}: LoopOptimizerPanelProps) {
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [crossfadeProgress, setCrossfadeProgress] = useState(0.5);

  const handleVideoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setAnalyzing(true);
    try {
      const analyzed = await analyzeVideoFile(file, 16);
      onVideoLoaded(analyzed.objectUrl, analyzed.result, analyzed.frames);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to analyze video file.');
    } finally {
      setAnalyzing(false);
      e.target.value = '';
    }
  };

  const handlePhotoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => onPhotoLoaded(img, file.name);
      img.onerror = () => setError('Could not decode image file.');
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      }
    };
    reader.onerror = () => setError('Could not read uploaded image.');
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const weights = cosineCrossfadeWeights(crossfadeProgress);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="glass-panel flex flex-col justify-between gap-4 rounded-2xl p-5 sm:flex-row sm:items-center">
        <div>
          <span className="mb-1 inline-flex items-center gap-1.5 rounded-full border border-sky-400/35 bg-sky-500/10 px-2.5 py-0.5 font-mono-tech text-[10px] font-medium text-sky-200">
            <Activity className="h-3 w-3" />
            MSE Similarity Loop Optimizer + Eulerian Photo Warp
          </span>
          <h2 className="font-display text-xl font-bold text-white sm:text-2xl">
            Loop Lab — Turn Any Clip or Photo into a Living Wallpaper
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-slate-300">
            Runs real browser-side keyframe extraction and pairwise Rec.709 RGB/luminance MSE analysis (Schödl et al., SIGGRAPH 2000) to find the cleanest loop seam, or applies Eulerian sinusoidal displacement (Holynski et al., CVPR 2021) to still photos.
          </p>
        </div>

        {sourceMode !== 'shader' && (
          <button
            type="button"
            onClick={onResetToShader}
            className="glass-pill flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium text-white hover:bg-white/15"
          >
            <RotateCcw className="h-3.5 w-3.5 text-sky-300" />
            Return to GLSL Shaders
          </button>
        )}
      </div>

      {/* Upload Drop Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Video Upload */}
        <div className="glass-panel flex flex-col justify-between rounded-2xl p-5">
          <div>
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-sky-400/30 bg-sky-500/15">
              <Film className="h-5 w-5 text-sky-300" />
            </div>
            <h3 className="font-display text-base font-semibold text-white">
              Upload Video Clip (.mp4 / .webm)
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">
              Extracts up to 16 keyframes, computes the full symmetric MSE matrix, and locks onto the optimal <span className="font-mono-tech text-sky-200">[start, end]</span> loop window with lowest boundary discontinuity.
            </p>
          </div>
          <div className="mt-4">
            <input
              ref={videoInputRef}
              type="file"
              accept="video/mp4,video/webm"
              className="hidden"
              onChange={handleVideoFile}
            />
            <button
              type="button"
              disabled={analyzing}
              onClick={() => videoInputRef.current?.click()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500/80 to-indigo-500/80 px-4 py-2.5 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-60"
            >
              {analyzing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Extracting Keyframes & Computing MSE…
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4" />
                  Choose Video File
                </>
              )}
            </button>
          </div>
        </div>

        {/* Photo Upload */}
        <div className="glass-panel flex flex-col justify-between rounded-2xl p-5">
          <div>
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-violet-400/30 bg-violet-500/15">
              <ImageIcon className="h-5 w-5 text-violet-300" />
            </div>
            <h3 className="font-display text-base font-semibold text-white">
              Animate Static Photo (.png / .jpg / .webp)
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">
              Feeds your image straight into our WebGL2 Eulerian sinusoidal displacement field with chromatic dispersion, frost blur, and mouse parallax — strictly periodic with zero seam.
            </p>
            {activePhotoName && sourceMode === 'photo' && (
              <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/10 px-2.5 py-1 font-mono-tech text-[11px] text-emerald-200">
                <Sparkles className="h-3 w-3" />
                Active: {activePhotoName}
              </div>
            )}
          </div>
          <div className="mt-4">
            <input
              ref={photoInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={handlePhotoFile}
            />
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-violet-400/45 bg-violet-500/20 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-violet-500/30"
            >
              <Upload className="h-4 w-4 text-violet-200" />
              Choose Static Photo
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-4 py-2.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* MSE Matrix & Loop Window Visualizer */}
      {loopWindow && frames.length > 0 ? (
        <div className="glass-panel rounded-2xl p-5">
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <MetricCard label="Optimal Window" value={`${loopWindow.startSec}s → ${loopWindow.endSec}s`} />
            <MetricCard label="Loop Duration" value={`${loopWindow.durationSec}s`} />
            <MetricCard label="Seam MSE" value={loopWindow.mseScore.toFixed(4)} />
            <MetricCard
              label="Smoothness"
              value={`${loopWindow.qualityPercent}%`}
              accent={loopWindow.qualityPercent >= 75 ? 'text-emerald-300' : 'text-amber-300'}
            />
          </div>

          {/* Keyframe Timeline Strip */}
          <div className="mb-5">
            <div className="mb-2 flex items-center justify-between text-xs text-slate-300">
              <span>Extracted Keyframes (highlighted = active seamless loop)</span>
              <span className="font-mono-tech text-[10px] text-sky-300">
                Cross-fade rec: {loopWindow.recommendedCrossfadeSec}s
              </span>
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-2">
              {frames.map((f) => {
                const inside = f.index >= loopWindow.startIndex && f.index <= loopWindow.endIndex;
                const isBoundary = f.index === loopWindow.startIndex || f.index === loopWindow.endIndex;
                return (
                  <div
                    key={f.index}
                    className={`relative w-20 shrink-0 overflow-hidden rounded-lg border transition ${
                      isBoundary
                        ? 'border-sky-400 ring-2 ring-sky-400/40'
                        : inside
                          ? 'border-violet-400/50'
                          : 'border-white/10 opacity-40'
                    }`}
                  >
                    <img src={f.dataUrl} alt={`Frame ${f.index}`} className="h-12 w-full object-cover" />
                    <div className="bg-[#07090F]/80 px-1 py-0.5 text-center font-mono-tech text-[9px] text-slate-200">
                      {f.timeSec.toFixed(1)}s
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* MSE Matrix Heatmap + Cosine Cross-fade Preview */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div>
              <h4 className="mb-2 font-display text-sm font-semibold text-white">
                Pairwise RGB/Luminance MSE Similarity Matrix
              </h4>
              <div
                className="grid gap-0.5 rounded-xl border border-white/10 bg-[#07090F]/80 p-2"
                style={{ gridTemplateColumns: `repeat(${loopWindow.matrix.length}, minmax(0, 1fr))` }}
              >
                {loopWindow.matrix.map((row, r) =>
                  row.map((val, c) => {
                    const similarity = Math.max(0, Math.min(1, 1 - Math.sqrt(val) * 2.2));
                    const isBest =
                      (r === loopWindow.startIndex && c === loopWindow.endIndex) ||
                      (r === loopWindow.endIndex && c === loopWindow.startIndex);
                    return (
                      <div
                        key={`${r}-${c}`}
                        title={`Frame ${r} ↔ ${c}: MSE ${val.toFixed(4)}`}
                        className={`aspect-square rounded-[2px] ${isBest ? 'ring-2 ring-white' : ''}`}
                        style={{
                          backgroundColor: `rgba(56, 189, 248, ${(0.08 + similarity * 0.88).toFixed(2)})`,
                        }}
                      />
                    );
                  })
                )}
              </div>
              <p className="mt-2 text-[11px] text-slate-400">
                Bright cyan cells indicate near-identical frames. White-ringed cell marks the chosen optimal loop seam.
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <h4 className="mb-2 font-display text-sm font-semibold text-white">
                Equal-Power Cosine Cross-Fade Stitch Preview
              </h4>
              <div className="relative mb-3 h-24 overflow-hidden rounded-xl border border-white/10 bg-[#07090F]">
                <img
                  src={frames[loopWindow.endIndex]?.dataUrl}
                  alt="Outgoing boundary frame"
                  className="absolute inset-0 h-full w-full object-cover"
                  style={{ opacity: weights.outWeight }}
                />
                <img
                  src={frames[loopWindow.startIndex]?.dataUrl}
                  alt="Incoming boundary frame"
                  className="absolute inset-0 h-full w-full object-cover"
                  style={{ opacity: weights.inWeight }}
                />
                <div className="absolute bottom-1.5 right-2 rounded bg-[#07090F]/75 px-2 py-0.5 font-mono-tech text-[10px] text-sky-200">
                  out {Math.round(weights.outWeight * 100)}% / in {Math.round(weights.inWeight * 100)}%
                </div>
              </div>
              <input
                type="range"
                className="lw-slider"
                min={0}
                max={1}
                step={0.01}
                value={crossfadeProgress}
                onChange={(e) => setCrossfadeProgress(parseFloat(e.target.value))}
                aria-label="Cross-fade progress"
              />
              <p className="mt-2 text-[11px] text-slate-400">
                Scrub across the boundary stitch: cos(πu/2) & sin(πu/2) preserve constant perceived luminance energy across the seam.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="glass-panel-subtle rounded-2xl p-6 text-center text-sm text-slate-400">
          Upload a local <span className="font-mono-tech text-slate-200">.mp4</span> or{' '}
          <span className="font-mono-tech text-slate-200">.webm</span> clip above to inspect its real pairwise MSE similarity matrix and optimal seamless loop window.
        </div>
      )}
    </div>
  );
}

function MetricCard({
  label,
  value,
  accent = 'text-white',
}: {
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
      <div className="text-[10px] uppercase tracking-wider text-slate-400">{label}</div>
      <div className={`mt-0.5 font-mono-tech text-sm font-semibold sm:text-base ${accent}`}>
        {value}
      </div>
    </div>
  );
}

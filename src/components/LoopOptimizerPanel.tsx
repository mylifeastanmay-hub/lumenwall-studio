import { useRef, useState } from 'react';
import {
  CheckCircle2,
  Film,
  Image as ImageIcon,
  RotateCcw,
  Sparkles,
  Upload,
} from 'lucide-react';

const MAX_VIDEO_BYTES = 80 * 1024 * 1024;

interface LoopOptimizerPanelProps {
  onVideoLoaded: (videoUrl: string, file: File) => void;
  onPhotoLoaded: (img: HTMLImageElement, fileName: string) => void;
  onKeepVideo?: () => void;
  onResetToShader: () => void;
  activeVideoName: string | null;
  activePhotoName: string | null;
  sourceMode: 'shader' | 'video' | 'photo';
  isConnected?: boolean;
  isBusy?: boolean;
}

export function LoopOptimizerPanel({
  onVideoLoaded,
  onPhotoLoaded,
  onKeepVideo,
  onResetToShader,
  activeVideoName,
  activePhotoName,
  sourceMode,
  isConnected = false,
  isBusy = false,
}: LoopOptimizerPanelProps) {
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleVideoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    if (file.size <= 0 || file.size > MAX_VIDEO_BYTES) {
      setError('Video must be under 80 MB (.mp4 or .webm).');
      e.target.value = '';
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    onVideoLoaded(objectUrl, file);
    e.target.value = '';
  };

  const handlePhotoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => onPhotoLoaded(img, file.name);
      img.onerror = () => setError('Could not open that photo file.');
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      }
    };
    reader.onerror = () => setError('Could not read that photo file.');
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      <div className="glass-panel flex flex-col justify-between gap-4 rounded-2xl p-5 sm:flex-row sm:items-center">
        <div>
          <span className="mb-1 inline-flex items-center gap-1.5 rounded-full border border-sky-400/35 bg-sky-500/10 px-2.5 py-0.5 font-mono-tech text-[10px] font-medium text-sky-200">
            <Sparkles className="h-3 w-3" />
            Full Video • No Trimming or Slicing
          </span>
          <h2 className="font-display text-xl font-bold text-white sm:text-2xl">
            Set Any Video or Photo Straight as Your Wallpaper
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-slate-300">
            Choose a video or photo from your computer. Your full video plays straight from start to finish behind your icons — no cropping, no loop slicing.
          </p>
        </div>

        {sourceMode !== 'shader' && (
          <button
            type="button"
            onClick={onResetToShader}
            className="glass-pill flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium text-white hover:bg-white/15"
          >
            <RotateCcw className="h-3.5 w-3.5 text-sky-300" />
            Back to Glass Wallpapers
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Video Upload */}
        <div className="glass-panel flex flex-col justify-between rounded-2xl p-5">
          <div>
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-sky-400/30 bg-sky-500/15">
              <Film className="h-5 w-5 text-sky-300" />
            </div>
            <h3 className="font-display text-base font-semibold text-white">
              Upload Your Video (.mp4 / .webm)
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">
              Selects your entire video straight as your live wallpaper (max 80 MB) with zero trimming or loop slicing.
            </p>
            {activeVideoName && sourceMode === 'video' && (
              <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/10 px-2.5 py-1 font-mono-tech text-[11px] text-emerald-200">
                <CheckCircle2 className="h-3 w-3" />
                Loaded: {activeVideoName}
              </div>
            )}
          </div>
          <div className="mt-4 space-y-2">
            <input
              ref={videoInputRef}
              type="file"
              accept="video/mp4,video/webm"
              className="hidden"
              onChange={handleVideoFile}
            />
            <button
              type="button"
              disabled={isBusy}
              onClick={() => videoInputRef.current?.click()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-500 px-4 py-2.5 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-60"
            >
              <Upload className="h-4 w-4" />
              Choose Video File
            </button>

            {sourceMode === 'video' && activeVideoName && onKeepVideo && isConnected && (
              <button
                type="button"
                disabled={isBusy}
                onClick={onKeepVideo}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-[#04130D] transition hover:bg-emerald-400 disabled:opacity-60"
              >
                <CheckCircle2 className="h-4 w-4" />
                Keep This Video as My Wallpaper
              </button>
            )}
          </div>
        </div>

        {/* Photo Upload */}
        <div className="glass-panel flex flex-col justify-between rounded-2xl p-5">
          <div>
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-violet-400/30 bg-violet-500/15">
              <ImageIcon className="h-5 w-5 text-violet-300" />
            </div>
            <h3 className="font-display text-base font-semibold text-white">
              Animate a Photo (.png / .jpg / .webp)
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">
              Adds soft, smooth glass wave motion to any still photo right inside the Studio preview frame.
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
              Choose Photo
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-4 py-2.5 text-xs text-rose-200">
          {error}
        </div>
      )}
    </div>
  );
}

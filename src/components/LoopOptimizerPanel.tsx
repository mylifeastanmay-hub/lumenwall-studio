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
    onVideoLoaded(URL.createObjectURL(file), file);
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
    <div id="upload" className="grid grid-cols-1 gap-[19px] md:grid-cols-2">
      {/* Straight Video Upload Card */}
      <div className="flex flex-col justify-between rounded-[23.8px] bg-[#2668fd] p-7 text-white sm:p-8">
        <div>
          <span className="lw-tag mb-4">Full Video</span>
          <div className="mb-3 flex items-center gap-2.5">
            <Film className="h-7 w-7 text-[#fdcb40]" />
            <h3 className="type-heading text-white">Drop in any video</h3>
          </div>
          <p className="type-body text-white/95">
            Upload your own .mp4 or .webm (up to 80 MB). It plays straight from start to finish with zero trimming or loop slicing.
          </p>
          {activeVideoName && sourceMode === 'video' && (
            <div className="mt-3 inline-flex items-center gap-1.5 rounded-[4.8px] bg-[#a7eb98] px-3 py-1 text-xs font-bold text-black">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Loaded: {activeVideoName}
            </div>
          )}
        </div>

        <div className="mt-6 flex flex-wrap gap-2.5">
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
            className="lw-pill lw-pill-yellow"
          >
            <Upload className="h-4 w-4" />
            Choose Video
          </button>
          {sourceMode === 'video' && activeVideoName && onKeepVideo && isConnected && (
            <button
              type="button"
              disabled={isBusy}
              onClick={onKeepVideo}
              className="lw-pill lw-pill-green"
            >
              <CheckCircle2 className="h-4 w-4" />
              Keep Video
            </button>
          )}
        </div>
      </div>

      {/* Animate Photo Card */}
      <div className="flex flex-col justify-between rounded-[23.8px] bg-[#fdcb40] p-7 text-black sm:p-8">
        <div>
          <span className="lw-tag mb-4">Photo Motion</span>
          <div className="mb-3 flex items-center gap-2.5">
            <ImageIcon className="h-7 w-7 text-[#fd4401]" />
            <h3 className="type-heading text-black">Animate a photo</h3>
          </div>
          <p className="type-body text-black/90">
            Turn any favorite .png, .jpg, or .webp photo into gentle, living wave motion right inside the Studio canvas.
          </p>
          {activePhotoName && sourceMode === 'photo' && (
            <div className="mt-3 inline-flex items-center gap-1.5 rounded-[4.8px] bg-white px-3 py-1 text-xs font-bold text-black">
              <Sparkles className="h-3.5 w-3.5 text-[#fd4401]" />
              Active: {activePhotoName}
            </div>
          )}
        </div>

        <div className="mt-6 flex flex-wrap gap-2.5">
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
            className="lw-pill lw-pill-blue"
          >
            <Upload className="h-4 w-4" />
            Choose Photo
          </button>
          {sourceMode !== 'shader' && (
            <button
              type="button"
              onClick={onResetToShader}
              className="lw-pill lw-pill-white"
            >
              <RotateCcw className="h-4 w-4" />
              Use Color Glass
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-[14px] bg-[#ffcccd] px-4 py-3 text-sm font-bold text-black md:col-span-2">
          {error}
        </div>
      )}
    </div>
  );
}

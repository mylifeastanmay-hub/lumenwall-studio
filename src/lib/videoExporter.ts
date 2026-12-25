import type {
  ExportFps,
  ExportProgress,
  ExportResolution,
  StudioParams,
} from '../types/studio';
import { LumenWallRenderer } from './webglStudio';

export interface ExportOptions {
  resolution: ExportResolution;
  fps: ExportFps;
  params: StudioParams;
  photoImage?: HTMLImageElement | null;
  onProgress: (progress: ExportProgress) => void;
  signal?: AbortSignal;
}

export function pickSupportedMimeType(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  for (const mime of candidates) {
    if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return null;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/**
 * Exports one strictly seamless periodic loop directly from an offscreen HD WebGL2 renderer
 * via canvas.captureStream() + MediaRecorder (VP9 with VP8 fallback).
 */
export async function exportSeamlessLoopVideo(options: ExportOptions): Promise<void> {
  const { resolution, fps, params, photoImage, onProgress, signal } = options;

  const mimeType = pickSupportedMimeType();
  if (!mimeType) {
    onProgress({
      phase: 'error',
      percent: 0,
      message: 'MediaRecorder WebM export is not supported in this browser.',
    });
    return;
  }

  const width = resolution === '1080p' ? 1920 : 1280;
  const height = resolution === '1080p' ? 1080 : 720;
  const videoBitsPerSecond = resolution === '1080p' ? 12_000_000 : 6_000_000;
  const durationMs = Math.max(1000, params.loopPeriod * 1000);

  const exportCanvas = document.createElement('canvas');
  exportCanvas.width = width;
  exportCanvas.height = height;

  const renderer = new LumenWallRenderer(exportCanvas);
  renderer.resize(width, height);
  if (photoImage && params.sourceMode === 'photo') {
    renderer.setPhoto(photoImage);
  }

  // Paint initial frame at phase 0 so stream starts clean
  renderer.render(params, 0, 0, 0);

  let stream: MediaStream;
  try {
    stream = exportCanvas.captureStream(fps);
  } catch (err) {
    renderer.dispose();
    onProgress({
      phase: 'error',
      percent: 0,
      message: err instanceof Error ? err.message : 'Canvas captureStream failed.',
    });
    return;
  }

  const chunks: BlobPart[] = [];
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond,
    });
  } catch {
    renderer.dispose();
    stream.getTracks().forEach((t) => t.stop());
    onProgress({
      phase: 'error',
      percent: 0,
      message: 'Could not initialize MediaRecorder with selected codec.',
    });
    return;
  }

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  onProgress({
    phase: 'recording',
    percent: 2,
    message: `Recording ${width}×${height} @ ${fps}fps (${params.loopPeriod}s loop)…`,
    mimeType,
  });

  await new Promise<void>((resolve) => {
    let rafId = 0;
    const startTs = performance.now();

    const finish = (aborted: boolean) => {
      cancelAnimationFrame(rafId);
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
      if (aborted) {
        stream.getTracks().forEach((t) => t.stop());
        renderer.dispose();
        onProgress({
          phase: 'idle',
          percent: 0,
          message: 'Export cancelled.',
        });
        resolve();
      }
    };

    const onAbort = () => finish(true);
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }

    recorder.onstop = () => {
      if (signal) signal.removeEventListener('abort', onAbort);
      stream.getTracks().forEach((t) => t.stop());
      renderer.dispose();

      if (signal?.aborted) {
        resolve();
        return;
      }

      onProgress({
        phase: 'finalizing',
        percent: 96,
        message: 'Packaging seamless WebM file…',
        mimeType,
      });

      const blob = new Blob(chunks, { type: mimeType });
      const filename = `lumenwall-${params.shaderId}-${resolution}-${fps}fps-${params.loopPeriod}s.webm`;
      triggerBlobDownload(blob, filename);

      onProgress({
        phase: 'done',
        percent: 100,
        message: `Downloaded ${filename} (${(blob.size / (1024 * 1024)).toFixed(1)} MB)`,
        mimeType,
      });
      resolve();
    };

    recorder.start(250);

    const step = (now: number) => {
      if (signal?.aborted) return;
      const elapsed = now - startTs;
      const rawProgress = Math.min(elapsed / durationMs, 1);
      // Strictly periodic phase from [0, 1) ending cleanly at 0
      renderer.render(params, rawProgress >= 1 ? 0 : rawProgress, 0, 0);

      const percent = Math.min(94, Math.max(2, Math.round(rawProgress * 94)));
      onProgress({
        phase: 'recording',
        percent,
        message: `Capturing frame stream (${Math.min(elapsed / 1000, params.loopPeriod).toFixed(1)}s / ${params.loopPeriod}s)…`,
        mimeType,
      });

      if (elapsed >= durationMs) {
        finish(false);
        return;
      }
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
  });
}

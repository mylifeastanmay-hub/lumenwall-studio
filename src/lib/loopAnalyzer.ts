import type { FrameThumbnail, LoopWindowResult } from '../types/studio';
import { clamp } from './validation';

/**
 * Computes perceptual Rec.709 luminance-weighted RGB Mean Squared Error normalized to [0, 1].
 * Grounded in Video Textures (Schödl et al., SIGGRAPH 2000) and perceptual weighting
 * highlighted by LPIPS (Zhang et al., CVPR 2018).
 */
export function computeFramePairMse(
  frameA: Uint8ClampedArray | Uint8Array,
  frameB: Uint8ClampedArray | Uint8Array
): number {
  const len = Math.min(frameA.length, frameB.length);
  const pixelCount = Math.floor(len / 4);
  if (pixelCount === 0) return 1;

  let weightedErrSum = 0;
  for (let i = 0; i < pixelCount * 4; i += 4) {
    const dr = (frameA[i] - frameB[i]) / 255;
    const dg = (frameA[i + 1] - frameB[i + 1]) / 255;
    const db = (frameA[i + 2] - frameB[i + 2]) / 255;

    const lumA = (0.2126 * frameA[i] + 0.7152 * frameA[i + 1] + 0.0722 * frameA[i + 2]) / 255;
    const lumB = (0.2126 * frameB[i] + 0.7152 * frameB[i + 1] + 0.0722 * frameB[i + 2]) / 255;
    const dLum = lumA - lumB;

    // 55% perceptual luminance error + 45% chroma RGB MSE
    const err = 0.55 * dLum * dLum + 0.45 * (0.2126 * dr * dr + 0.7152 * dg * dg + 0.0722 * db * db);
    weightedErrSum += err;
  }

  return clamp(weightedErrSum / pixelCount, 0, 1);
}

/**
 * Builds a symmetric N x N normalized MSE similarity matrix across frames.
 */
export function buildMseMatrix(frames: Array<Pick<FrameThumbnail, 'data'>>): number[][] {
  const n = frames.length;
  const matrix: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const mse = computeFramePairMse(frames[i].data, frames[j].data);
      matrix[i][j] = mse;
      matrix[j][i] = mse;
    }
  }
  return matrix;
}

/**
 * Finds the optimal seamless loop window [startIndex, endIndex] minimizing seam MSE
 * while enforcing a minimum window length (fraction of total frames).
 */
export function findBestLoopWindow(
  frames: Array<Pick<FrameThumbnail, 'data' | 'timeSec'>>,
  minSpanRatio = 0.35
): LoopWindowResult {
  const n = frames.length;
  if (n < 2) {
    return {
      startIndex: 0,
      endIndex: 0,
      startSec: 0,
      endSec: frames[0]?.timeSec ?? 0,
      durationSec: 0,
      mseScore: 0,
      qualityPercent: 100,
      matrix: [[0]],
      recommendedCrossfadeSec: 0,
    };
  }

  const matrix = buildMseMatrix(frames);
  const minSpan = Math.max(1, Math.min(n - 1, Math.floor(n * clamp(minSpanRatio, 0.1, 0.9))));

  let bestStart = 0;
  let bestEnd = n - 1;
  let bestMse = Infinity;

  for (let i = 0; i < n; i++) {
    for (let j = i + minSpan; j < n; j++) {
      const score = matrix[i][j];
      if (score < bestMse) {
        bestMse = score;
        bestStart = i;
        bestEnd = j;
      }
    }
  }

  const startSec = Number(frames[bestStart].timeSec.toFixed(2));
  const endSec = Number(frames[bestEnd].timeSec.toFixed(2));
  const durationSec = Number(Math.max(0.1, endSec - startSec).toFixed(2));
  const normalizedMse = Number(bestMse.toFixed(5));

  // Map perceptual MSE (0..0.15 practical range) into an intuitive 0..100 smoothness score
  const qualityPercent = Number(clamp((1 - Math.sqrt(bestMse) * 2.15) * 100, 0, 100).toFixed(1));
  const recommendedCrossfadeSec = Number(clamp(durationSec * 0.14, 0.25, 1.5).toFixed(2));

  return {
    startIndex: bestStart,
    endIndex: bestEnd,
    startSec,
    endSec,
    durationSec,
    mseScore: normalizedMse,
    qualityPercent,
    matrix,
    recommendedCrossfadeSec,
  };
}

/**
 * Equal-power cosine cross-fade weights (outWeight, inWeight) for progress u in [0, 1].
 * Ensures perceptually flat brightness/energy across the loop boundary stitch.
 */
export function cosineCrossfadeWeights(u: number): { outWeight: number; inWeight: number } {
  const t = clamp(u, 0, 1);
  const angle = t * Math.PI * 0.5;
  const outWeight = Math.cos(angle);
  const inWeight = Math.sin(angle);
  return { outWeight, inWeight };
}

function seekVideo(video: HTMLVideoElement, targetSec: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const onSeeked = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error('Failed to seek uploaded video frame'));
    };
    const cleanup = () => {
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
    };
    video.addEventListener('seeked', onSeeked, { once: true });
    video.addEventListener('error', onError, { once: true });
    video.currentTime = targetSec;
  });
}

/**
 * Extracts evenly spaced downsampled keyframes from a real uploaded video File
 * and returns both thumbnails and the computed optimal loop window.
 */
export async function analyzeVideoFile(
  file: File,
  maxFrames = 18
): Promise<{
  objectUrl: string;
  durationSec: number;
  width: number;
  height: number;
  frames: FrameThumbnail[];
  result: LoopWindowResult;
}> {
  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = objectUrl;

  await new Promise<void>((resolve, reject) => {
    const onLoaded = () => {
      cleanup();
      resolve();
    };
    const onErr = () => {
      cleanup();
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode uploaded video file. Use MP4 or WebM.'));
    };
    const cleanup = () => {
      video.removeEventListener('loadedmetadata', onLoaded);
      video.removeEventListener('error', onErr);
    };
    video.addEventListener('loadedmetadata', onLoaded, { once: true });
    video.addEventListener('error', onErr, { once: true });
  });

  const durationSec = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
  const thumbW = 48;
  const thumbH = 27;
  const canvas = document.createElement('canvas');
  canvas.width = thumbW;
  canvas.height = thumbH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    URL.revokeObjectURL(objectUrl);
    throw new Error('2D Canvas context unavailable for loop analysis.');
  }

  const count = Math.max(4, Math.min(maxFrames, Math.round(durationSec * 2.5)));
  const frames: FrameThumbnail[] = [];

  for (let i = 0; i < count; i++) {
    const timeSec = (durationSec * i) / Math.max(1, count - 1);
    const safeSeek = Math.min(Math.max(0, timeSec), Math.max(0, durationSec - 0.05));
    await seekVideo(video, safeSeek);
    ctx.drawImage(video, 0, 0, thumbW, thumbH);
    const img = ctx.getImageData(0, 0, thumbW, thumbH);
    frames.push({
      index: i,
      timeSec: Number(safeSeek.toFixed(2)),
      width: thumbW,
      height: thumbH,
      data: new Uint8ClampedArray(img.data),
      dataUrl: canvas.toDataURL('image/jpeg', 0.65),
    });
  }

  video.src = '';
  const result = findBestLoopWindow(frames, 0.35);

  return {
    objectUrl,
    durationSec: Number(durationSec.toFixed(2)),
    width: video.videoWidth,
    height: video.videoHeight,
    frames,
    result,
  };
}

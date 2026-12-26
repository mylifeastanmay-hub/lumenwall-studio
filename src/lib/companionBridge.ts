import type { BridgeHealth, StudioParams } from '../types/studio';
import { isSafeHttpUrl, serializePresetConfig } from './validation';

export const BRIDGE_BASE_URL = 'http://127.0.0.1:47890';
export const EXE_DOWNLOAD_URL =
  'https://github.com/mylifeastanmay-hub/lumenwall-studio/releases/download/v4.0.0/LumenWall.exe';
export const DMG_DOWNLOAD_URL =
  'https://github.com/mylifeastanmay-hub/lumenwall-studio/releases/download/v4.0.0/LumenWall.dmg';

export function detectPlatform(): 'mac' | 'windows' {
  if (typeof navigator === 'undefined') return 'windows';
  const ua = `${navigator.platform || ''} ${navigator.userAgent || ''}`;
  return /mac|darwin/i.test(ua) ? 'mac' : 'windows';
}

export async function probeBridgeHealth(timeoutMs = 1500): Promise<BridgeHealth> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${BRIDGE_BASE_URL}/api/health`, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) {
      return {
        connected: false,
        checkedAt: Date.now(),
        error: `HTTP ${res.status}`,
      };
    }
    const data = (await res.json()) as Record<string, unknown>;
    return {
      connected: true,
      version: typeof data.version === 'string' ? data.version : '4.0.0',
      backend: typeof data.backend === 'string' ? data.backend : undefined,
      attached: Boolean(data.attached),
      attachMode: typeof data.attach_mode === 'string' ? data.attach_mode : null,
      osWallpaperSynced: Boolean(data.os_wallpaper_synced),
      lockscreenSynced: Boolean(data.lockscreen_synced),
      kept: Boolean(data.kept),
      deleted: Boolean(data.deleted),
      paused: Boolean(data.paused),
      pauseReason: typeof data.pause_reason === 'string' ? data.pause_reason : null,
      activeUrl: typeof data.active_url === 'string' ? data.active_url : null,
      batteryMode: Boolean(data.battery_mode),
      checkedAt: Date.now(),
    };
  } catch (err) {
    return {
      connected: false,
      checkedAt: Date.now(),
      error: err instanceof Error ? err.message : 'App not running',
    };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function applyPresetToBridge(
  targetUrl: string,
  params: StudioParams
): Promise<{ ok: boolean; message: string }> {
  if (!isSafeHttpUrl(targetUrl)) {
    return { ok: false, message: 'Invalid target URL.' };
  }
  try {
    const res = await fetch(`${BRIDGE_BASE_URL}/api/apply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: targetUrl,
        preset: serializePresetConfig(params),
      }),
    });
    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok || data.ok === false) {
      return {
        ok: false,
        message: typeof data.error === 'string' ? data.error : 'Could not preview wallpaper.',
      };
    }
    return { ok: true, message: 'Previewing live on your desktop!' };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Open LumenWall.exe first.',
    };
  }
}

export async function keepShaderWallpaper(
  targetUrl: string,
  params: StudioParams
): Promise<{ ok: boolean; message: string }> {
  if (!isSafeHttpUrl(targetUrl)) {
    return { ok: false, message: 'Invalid wallpaper URL.' };
  }
  try {
    const res = await fetch(`${BRIDGE_BASE_URL}/api/keep`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: targetUrl,
        preset: serializePresetConfig(params),
      }),
    });
    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok || data.ok === false) {
      return {
        ok: false,
        message: typeof data.error === 'string' ? data.error : 'Could not keep wallpaper.',
      };
    }
    return {
      ok: true,
      message:
        'Kept! Active on your Desktop, Lock Screen & Startup — you can safely close this website.',
    };
  } catch {
    return {
      ok: false,
      message: 'Please download and open LumenWall.exe once first.',
    };
  }
}

export async function keepVideoWallpaper(
  file: File,
  params: StudioParams
): Promise<{ ok: boolean; message: string }> {
  const MAX_BYTES = 80 * 1024 * 1024;
  if (file.size <= 0 || file.size > MAX_BYTES) {
    return {
      ok: false,
      message: 'Video must be under 80 MB (.mp4 or .webm).',
    };
  }
  try {
    const res = await fetch(`${BRIDGE_BASE_URL}/api/upload-video?keep=1`, {
      method: 'POST',
      headers: {
        'Content-Type': file.type || 'application/octet-stream',
        'X-LumenWall-Scrim': params.scrimOpacity.toFixed(2),
      },
      body: file,
    });
    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok || data.ok === false) {
      return {
        ok: false,
        message: typeof data.error === 'string' ? data.error : 'Could not apply video wallpaper.',
      };
    }
    return {
      ok: true,
      message:
        'Kept! Your video is now live on your Desktop, Lock Screen & Startup — you can close this website.',
    };
  } catch {
    return {
      ok: false,
      message: 'Please download and open LumenWall.exe once first.',
    };
  }
}

export async function deleteWallpaper(): Promise<{ ok: boolean; message: string }> {
  try {
    const res = await fetch(`${BRIDGE_BASE_URL}/api/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok || data.ok === false) {
      return {
        ok: false,
        message: typeof data.error === 'string' ? data.error : 'Could not delete wallpaper.',
      };
    }
    return {
      ok: true,
      message: 'Deleted! Your original Windows Desktop & Lock Screen wallpaper are restored.',
    };
  } catch {
    return { ok: false, message: 'LumenWall app is not currently open.' };
  }
}

export async function sendBridgeAction(
  action: 'pause' | 'resume' | 'stop' | 'restore-wallpaper'
): Promise<{ ok: boolean; message: string }> {
  try {
    const res = await fetch(`${BRIDGE_BASE_URL}/api/${action}`, { method: 'POST' });
    if (!res.ok) return { ok: false, message: `Action failed (${res.status}).` };
    return { ok: true, message: 'Updated!' };
  } catch {
    return { ok: false, message: 'LumenWall app is not currently open.' };
  }
}

export function buildWallpaperPlayerUrl(baseOrigin: string, params: StudioParams): string {
  const qs = new URLSearchParams();
  qs.set('wallpaper', '1');
  qs.set('shader', params.shaderId);
  qs.set('frost', params.frostBlur.toFixed(2));
  qs.set('disp', params.chromaticDispersion.toFixed(2));
  qs.set('speed', params.refractionSpeed.toFixed(2));
  qs.set('period', String(params.loopPeriod));
  qs.set('hue', String(Math.round(params.hueShift)));
  qs.set('scrim', params.scrimOpacity.toFixed(2));
  return `${baseOrigin.replace(/\/$/, '')}/?${qs.toString()}`;
}

export function triggerExeDownload(): void {
  const a = document.createElement('a');
  a.href = EXE_DOWNLOAD_URL;
  a.download = 'LumenWall.exe';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function triggerDmgDownload(): void {
  const a = document.createElement('a');
  a.href = DMG_DOWNLOAD_URL;
  a.download = 'LumenWall.dmg';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

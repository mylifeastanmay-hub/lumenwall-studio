import rawEngineSource from '../../desktop/lumenwall_engine.py?raw';
import rawAppSource from '../../desktop/lumenwall_app.py?raw';
import rawInstallerSource from '../../desktop/Install-LumenWall.ps1?raw';
import type { BridgeHealth, StudioParams } from '../types/studio';
import { isSafeHttpUrl, serializePresetConfig } from './validation';

export const BRIDGE_BASE_URL = 'http://127.0.0.1:47890';

export async function probeBridgeHealth(timeoutMs = 1800): Promise<BridgeHealth> {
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
      version: typeof data.version === 'string' ? data.version : '3.0.0',
      backend: typeof data.backend === 'string' ? data.backend : undefined,
      attached: Boolean(data.attached),
      attachMode: typeof data.attach_mode === 'string' ? data.attach_mode : null,
      osWallpaperSynced: Boolean(data.os_wallpaper_synced),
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
      error: err instanceof Error ? err.message : 'Bridge unreachable',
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
    return { ok: false, message: 'Invalid target URL (only http/https allowed).' };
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
        message: typeof data.error === 'string' ? data.error : `Bridge rejected request (${res.status}).`,
      };
    }
    return { ok: true, message: 'Live wallpaper applied behind your Windows desktop icons!' };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Could not contact local LumenWall bridge.',
    };
  }
}

export async function sendBridgeAction(
  action: 'pause' | 'resume' | 'stop' | 'restore-wallpaper'
): Promise<{ ok: boolean; message: string }> {
  try {
    const res = await fetch(`${BRIDGE_BASE_URL}/api/${action}`, { method: 'POST' });
    if (!res.ok) return { ok: false, message: `Bridge returned HTTP ${res.status}` };
    return { ok: true, message: `Sent /api/${action} to desktop engine.` };
  } catch {
    return { ok: false, message: 'Local bridge is offline.' };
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

export function downloadTextFile(content: string, filename: string, mime = 'text/plain'): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Returns the full, ready-to-run desktop/lumenwall_engine.py pre-populated
 * with the user's selected LumenWall wallpaper URL.
 */
export function buildDownloadableEngineScript(wallpaperUrl: string): string {
  const safeJsonUrl = JSON.stringify(wallpaperUrl);
  return rawEngineSource.replace(
    /^DEFAULT_WALLPAPER_URL\s*=\s*.*$/m,
    () => `DEFAULT_WALLPAPER_URL = ${safeJsonUrl}`
  );
}

export function buildDownloadableAppScript(): string {
  return rawAppSource;
}

/**
 * Returns the full, ready-to-run desktop/Install-LumenWall.ps1 pre-populated
 * with the user's selected LumenWall wallpaper URL.
 */
export function buildDownloadableInstallerScript(wallpaperUrl: string): string {
  const safePsUrl = wallpaperUrl.replace(/`/g, '``').replace(/"/g, '`"').replace(/\$/g, '`$');
  return rawInstallerSource.replace(
    /\[string\]\$WallpaperUrl\s*=\s*"[^"]*"/,
    () => `[string]$WallpaperUrl = "${safePsUrl}"`
  );
}

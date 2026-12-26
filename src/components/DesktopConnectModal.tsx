import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  MonitorPlay,
  Pause,
  Play,
  RefreshCw,
  Square,
  Terminal,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { BridgeHealth, StudioParams } from '../types/studio';
import {
  BRIDGE_BASE_URL,
  applyPresetToBridge,
  buildDownloadableAppScript,
  buildDownloadableEngineScript,
  buildDownloadableInstallerScript,
  buildWallpaperPlayerUrl,
  downloadTextFile,
  probeBridgeHealth,
  sendBridgeAction,
} from '../lib/companionBridge';

interface DesktopConnectModalProps {
  open: boolean;
  onClose: () => void;
  params: StudioParams;
  bridgeHealth: BridgeHealth | null;
  onHealthUpdate: (health: BridgeHealth) => void;
}

export function DesktopConnectModal({
  open,
  onClose,
  params,
  bridgeHealth,
  onHealthUpdate,
}: DesktopConnectModalProps) {
  const [checking, setChecking] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [statusKind, setStatusKind] = useState<'ok' | 'err'>('ok');
  const [copied, setCopied] = useState(false);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://lumenwall-studio.vercel.app';
  const wallpaperUrl = buildWallpaperPlayerUrl(origin, params);
  const psOneLiner = `python "$env:LOCALAPPDATA\\LumenWall\\lumenwall_engine.py" --bridge --url "${wallpaperUrl}"`;

  const recheck = async () => {
    setChecking(true);
    const health = await probeBridgeHealth();
    onHealthUpdate(health);
    setChecking(false);
  };

  useEffect(() => {
    if (!open) return;
    void recheck();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const connected = Boolean(bridgeHealth?.connected);

  const handleApplyLive = async () => {
    const res = await applyPresetToBridge(wallpaperUrl, params);
    setStatusKind(res.ok ? 'ok' : 'err');
    setStatusMsg(res.message);
    if (res.ok) void recheck();
  };

  const handleAction = async (action: 'pause' | 'resume' | 'stop' | 'restore-wallpaper') => {
    const res = await sendBridgeAction(action);
    setStatusKind(res.ok ? 'ok' : 'err');
    setStatusMsg(res.message);
    void recheck();
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(psOneLiner);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setStatusKind('err');
      setStatusMsg('Clipboard permission denied.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#07090F]/75 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="desktop-connect-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-panel relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl p-5 sm:p-6">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 rounded-xl border border-white/10 bg-white/5 p-1.5 text-slate-300 transition hover:bg-white/15 hover:text-white"
          aria-label="Close modal"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="mb-4 flex items-center gap-3 pr-8">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-sky-400/40 bg-sky-500/15">
            <MonitorPlay className="h-5 w-5 text-sky-300" />
          </div>
          <div>
            <h2 id="desktop-connect-title" className="font-display text-lg font-bold text-white">
              Set as Native Windows Laptop Wallpaper
            </h2>
            <p className="font-mono-tech text-[11px] text-slate-400">
              Companion Bridge • {BRIDGE_BASE_URL}
            </p>
          </div>
        </div>

        {/* Live Health Status */}
        <div
          className={`mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 ${
            connected
              ? 'border-emerald-400/40 bg-emerald-500/10'
              : 'border-white/15 bg-white/[0.04]'
          }`}
        >
          <div className="flex items-center gap-2 text-xs">
            {connected ? (
              <Wifi className="h-4 w-4 text-emerald-300" />
            ) : (
              <WifiOff className="h-4 w-4 text-slate-400" />
            )}
            <span className="font-semibold text-white">
              {connected
                ? `Connected (${
                    bridgeHealth?.backend?.startsWith('native') ? 'Native Dual-Layer GPU' : 'Engine'
                  } v${bridgeHealth?.version ?? '3.0.0'})`
                : 'Local Engine Not Detected'}
            </span>
            {connected && bridgeHealth?.osWallpaperSynced && (
              <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono-tech text-[10px] text-emerald-200">
                OS wallpaper replaced
              </span>
            )}
            {connected && bridgeHealth?.attached && (
              <span className="rounded bg-sky-500/20 px-1.5 py-0.5 font-mono-tech text-[10px] text-sky-200">
                fused:{' '}
                {bridgeHealth.attachMode === 'progman_behind_defview'
                  ? 'Win11 Progman'
                  : bridgeHealth.attachMode === 'workerw_sibling'
                  ? 'Win10 WorkerW'
                  : bridgeHealth.attachMode === 'progman_root'
                  ? 'Progman Root'
                  : 'Desktop Host'}
              </span>
            )}
            {connected && bridgeHealth?.paused && (
              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono-tech text-[10px] text-amber-200">
                paused: {bridgeHealth.pauseReason ?? 'manual'}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={recheck}
            disabled={checking}
            className="flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/15"
          >
            <RefreshCw className={`h-3 w-3 ${checking ? 'animate-spin' : ''}`} />
            Re-probe
          </button>
        </div>

        {/* Connected Actions */}
        {connected ? (
          <div className="mb-5 space-y-3">
            <button
              type="button"
              onClick={handleApplyLive}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-violet-500 px-4 py-3 text-sm font-semibold text-white shadow-cyan-glow hover:brightness-110"
            >
              <MonitorPlay className="h-4 w-4" />
              Apply Active Shader Behind Desktop Icons
            </button>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <button
                type="button"
                onClick={() => handleAction('pause')}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 py-2 text-xs text-slate-200 hover:bg-white/15"
              >
                <Pause className="h-3.5 w-3.5" />
                Pause
              </button>
              <button
                type="button"
                onClick={() => handleAction('resume')}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 py-2 text-xs text-slate-200 hover:bg-white/15"
              >
                <Play className="h-3.5 w-3.5" />
                Resume
              </button>
              <button
                type="button"
                onClick={() => handleAction('restore-wallpaper')}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/10 py-2 text-xs text-amber-200 hover:bg-amber-500/20"
              >
                Restore OS
              </button>
              <button
                type="button"
                onClick={() => handleAction('stop')}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-rose-400/35 bg-rose-500/10 py-2 text-xs text-rose-200 hover:bg-rose-500/20"
              >
                <Square className="h-3.5 w-3.5" />
                Stop Engine
              </button>
            </div>
          </div>
        ) : (
          <div className="mb-5 space-y-3">
            <p className="text-xs leading-relaxed text-slate-300">
              Download the v3.0 <strong>Standalone Desktop App</strong> + <strong>Dual-Layer Windows Engine</strong> pre-configured with your active <span className="font-mono-tech text-sky-200">{params.shaderId}</span> preset. It literally replaces your real Windows OS wallpaper (<code>SPI_SETDESKWALLPAPER</code>, with 1-click backup/restore) AND runs a <code>WS_EX_LAYERED</code> live GPU shader/video canvas behind your icons on Windows 10 &amp; Windows 11 (24H2/25H2).
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <button
                type="button"
                onClick={() =>
                  downloadTextFile(
                    buildDownloadableEngineScript(wallpaperUrl),
                    'lumenwall_engine.py',
                    'text/x-python'
                  )
                }
                className="flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-500/90 to-indigo-500/90 px-3 py-2.5 text-xs font-semibold text-white hover:brightness-110"
              >
                <Download className="h-3.5 w-3.5" />
                lumenwall_engine.py
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadTextFile(
                    buildDownloadableAppScript(),
                    'lumenwall_app.py',
                    'text/x-python'
                  )
                }
                className="flex items-center justify-center gap-1.5 rounded-xl border border-sky-400/45 bg-sky-500/20 px-3 py-2.5 text-xs font-semibold text-white hover:bg-sky-500/30"
              >
                <Download className="h-3.5 w-3.5" />
                lumenwall_app.py
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadTextFile(
                    buildDownloadableInstallerScript(wallpaperUrl),
                    'Install-LumenWall.ps1',
                    'text/plain'
                  )
                }
                className="flex items-center justify-center gap-1.5 rounded-xl border border-violet-400/45 bg-violet-500/20 px-3 py-2.5 text-xs font-semibold text-white hover:bg-violet-500/30"
              >
                <Download className="h-3.5 w-3.5" />
                Install-LumenWall.ps1
              </button>
            </div>
          </div>
        )}

        {/* PowerShell One-Liner */}
        <div className="mb-4 rounded-xl border border-white/10 bg-[#07090F]/75 p-3">
          <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-400">
            <span className="flex items-center gap-1.5 font-mono-tech">
              <Terminal className="h-3.5 w-3.5 text-sky-300" />
              PowerShell 1-Liner
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] text-slate-200 hover:bg-white/15"
            >
              {copied ? <Check className="h-3 w-3 text-emerald-300" /> : <Copy className="h-3 w-3" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <code className="block overflow-x-auto whitespace-nowrap font-mono-tech text-[11px] text-sky-200">
            {psOneLiner}
          </code>
        </div>

        {/* Cross-platform notes */}
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-[11px] leading-relaxed text-slate-300">
          <strong className="text-white">macOS & Linux:</strong> Export your seamless HD{' '}
          <span className="font-mono-tech text-sky-200">.webm</span> loop from the Studio panel, then load it into{' '}
          <em>Aerial / Plash</em> (macOS) or <em>Hidamari / Wallpaper Engine Proton</em> (Linux Wayland/X11).
        </div>

        {statusMsg && (
          <div
            className={`mt-4 rounded-xl border px-3 py-2 text-xs ${
              statusKind === 'ok'
                ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-200'
                : 'border-rose-400/40 bg-rose-500/10 text-rose-200'
            }`}
          >
            {statusMsg}
          </div>
        )}
      </div>
    </div>
  );
}

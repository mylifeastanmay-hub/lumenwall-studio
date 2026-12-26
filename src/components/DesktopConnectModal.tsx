import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Loader2,
  MonitorCheck,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import type { BridgeHealth } from '../types/studio';
import {
  detectPlatform,
  probeBridgeHealth,
  triggerDmgDownload,
  triggerExeDownload,
} from '../lib/companionBridge';

interface DesktopConnectModalProps {
  open: boolean;
  onClose: () => void;
  bridgeHealth: BridgeHealth | null;
  onHealthUpdate: (health: BridgeHealth) => void;
  onKeep: () => Promise<void>;
  onDelete: () => Promise<void>;
  isBusy: boolean;
  statusMsg: string | null;
  statusKind: 'ok' | 'err';
}

export function DesktopConnectModal({
  open,
  onClose,
  bridgeHealth,
  onHealthUpdate,
  onKeep,
  onDelete,
  isBusy,
  statusMsg,
  statusKind,
}: DesktopConnectModalProps) {
  const [downloadedOs, setDownloadedOs] = useState<'windows' | 'mac' | null>(null);
  const detectedOs = detectPlatform();

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const poll = async () => {
      const h = await probeBridgeHealth(1200);
      if (!cancelled) onHealthUpdate(h);
    };
    void poll();
    const id = window.setInterval(() => void poll(), 2500);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      window.removeEventListener('keydown', onKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const connected = Boolean(bridgeHealth?.connected);
  const activeInstructions = downloadedOs ?? detectedOs;

  const handleDownloadWin = () => {
    triggerExeDownload();
    setDownloadedOs('windows');
  };

  const handleDownloadMac = () => {
    triggerDmgDownload();
    setDownloadedOs('mac');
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
      <div className="glass-panel relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl p-6">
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
            {connected ? (
              <MonitorCheck className="h-5 w-5 text-emerald-300" />
            ) : (
              <Download className="h-5 w-5 text-sky-300" />
            )}
          </div>
          <div>
            <h2 id="desktop-connect-title" className="font-display text-lg font-bold text-white">
              {connected ? 'Your Laptop Is Connected' : 'Get LumenWall (Free)'}
            </h2>
            <p className="text-xs text-slate-400">
              {connected
                ? 'Eco Mode active • Desktop & Lock Screen ready'
                : 'Windows (.exe) & macOS (.dmg) • Zero coding required'}
            </p>
          </div>
        </div>

        {connected ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
              <Zap className="h-4 w-4 shrink-0 text-emerald-300" />
              <span>
                {bridgeHealth?.kept
                  ? 'Wallpaper is Kept — it stays alive even after you close this site or restart.'
                  : 'Connected and ready — click Keep Wallpaper to save it on Desktop, Lock Screen & Startup.'}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void onKeep()}
                className="flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-bold text-[#04130D] transition hover:bg-emerald-400 disabled:opacity-60"
              >
                {isBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                Keep Wallpaper
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void onDelete()}
                className="flex items-center justify-center gap-2 rounded-xl border border-rose-400/50 bg-rose-500/15 px-4 py-3 text-sm font-bold text-rose-200 transition hover:bg-rose-500/25 disabled:opacity-60"
              >
                <Trash2 className="h-4 w-4" />
                Delete Wallpaper
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {detectedOs === 'mac' ? (
                <>
                  <button
                    type="button"
                    onClick={handleDownloadMac}
                    className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-violet-500 px-4 py-3 text-sm font-bold text-white shadow-cyan-glow transition hover:brightness-110"
                  >
                    <Download className="h-4 w-4" />
                    Mac (.dmg)
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadWin}
                    className="flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/[0.06] px-4 py-3 text-sm font-semibold text-white transition hover:bg-white/15"
                  >
                    <Download className="h-4 w-4 text-sky-300" />
                    Windows (.exe)
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleDownloadWin}
                    className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-violet-500 px-4 py-3 text-sm font-bold text-white shadow-cyan-glow transition hover:brightness-110"
                  >
                    <Download className="h-4 w-4" />
                    Windows (.exe)
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadMac}
                    className="flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/[0.06] px-4 py-3 text-sm font-semibold text-white transition hover:bg-white/15"
                  >
                    <Download className="h-4 w-4 text-sky-300" />
                    Mac (.dmg)
                  </button>
                </>
              )}
            </div>

            {activeInstructions === 'mac' ? (
              <ol className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-xs leading-relaxed text-slate-200">
                <li>
                  <strong className="text-sky-300">1.</strong> Click <strong>Mac (.dmg)</strong> above to download <strong>LumenWall.dmg</strong>.
                </li>
                <li>
                  <strong className="text-sky-300">2.</strong> Open <strong>LumenWall.dmg</strong>, drag <strong>LumenWall</strong> into <strong>Applications</strong>, and launch it once.
                </li>
                <li>
                  <strong className="text-sky-300">3.</strong> Click <strong>Keep Wallpaper</strong> — your Mac Desktop &amp; Lock Screen update automatically and stay alive even after closing this site.
                </li>
              </ol>
            ) : (
              <ol className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-xs leading-relaxed text-slate-200">
                <li>
                  <strong className="text-sky-300">1.</strong> Click <strong>Windows (.exe)</strong> above to download <strong>LumenWall.exe</strong>.
                </li>
                <li>
                  <strong className="text-sky-300">2.</strong> Open <strong>LumenWall.exe</strong> once — it sets itself up automatically in seconds (no PowerShell, no setup wizard).
                </li>
                <li>
                  <strong className="text-sky-300">3.</strong> Click <strong>Keep Wallpaper</strong> — your Desktop, Lock Screen &amp; Startup stay updated even if you close this site.
                </li>
              </ol>
            )}

            {downloadedOs && (
              <div className="flex items-center gap-2 rounded-xl border border-sky-400/35 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Download started ({downloadedOs === 'mac' ? 'LumenWall.dmg' : 'LumenWall.exe'})! Open LumenWall and this window will connect automatically…
              </div>
            )}

            <p className="text-[11px] leading-relaxed text-slate-400">
              Your crisp LumenWall wallpaper appears immediately on the Lock Screen before you enter your password, then smoothly animates once you unlock. Auto-pauses whenever you open a fullscreen or maximized app so battery impact stays near zero.
            </p>
          </div>
        )}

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

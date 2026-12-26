import { useEffect, useState } from 'react';
import { CheckCircle2, Download, Loader2, Trash2, X } from 'lucide-react';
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="desktop-connect-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[23.8px] bg-white p-7 text-black sm:p-8">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#f3efe0] text-black transition hover:bg-[#fdcb40]"
          aria-label="Close modal"
        >
          <X className="h-5 w-5" />
        </button>

        <span className="lw-tag mb-3 bg-[#fff2b7]">
          {connected ? 'Connected' : 'Free Download'}
        </span>
        <h2 id="desktop-connect-title" className="type-heading pr-10 text-black">
          {connected ? 'Your laptop is ready to play.' : 'Get LumenWall for your laptop.'}
        </h2>
        <p className="type-body mt-2 text-black/80">
          {connected
            ? 'Keep your current video or shader on your Desktop & Lock Screen, or delete it anytime.'
            : 'Windows (.exe) & Mac (.dmg). No coding, no PowerShell, sets itself up in seconds.'}
        </p>

        <div className="mt-6">
          {connected ? (
            <div className="space-y-4">
              <div className="rounded-[16px] bg-[#a7eb98] px-4 py-3 text-sm font-bold text-black">
                {bridgeHealth?.kept
                  ? 'Wallpaper is Kept — it stays alive even if you close this website or restart.'
                  : 'Connected and ready! Click Keep Wallpaper to save it on Desktop & Lock Screen.'}
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void onKeep()}
                  className="lw-pill lw-pill-green w-full"
                >
                  {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                  Keep Wallpaper
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void onDelete()}
                  className="lw-pill lw-pill-orange w-full"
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
                      className="lw-pill lw-pill-blue w-full"
                    >
                      <Download className="h-4 w-4" />
                      Mac (.dmg)
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadWin}
                      className="lw-pill lw-pill-yellow w-full"
                    >
                      <Download className="h-4 w-4" />
                      Windows (.exe)
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleDownloadWin}
                      className="lw-pill lw-pill-blue w-full"
                    >
                      <Download className="h-4 w-4" />
                      Windows (.exe)
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadMac}
                      className="lw-pill lw-pill-yellow w-full"
                    >
                      <Download className="h-4 w-4" />
                      Mac (.dmg)
                    </button>
                  </>
                )}
              </div>

              {activeInstructions === 'mac' ? (
                <ol className="space-y-2 rounded-[16px] bg-[#f3efe0] p-4 text-sm font-medium text-black">
                  <li><strong>1.</strong> Download <strong>LumenWall.dmg</strong>.</li>
                  <li><strong>2.</strong> Open it and drag <strong>LumenWall</strong> into <strong>Applications</strong>.</li>
                  <li><strong>3.</strong> Open it once, then click <strong>Keep Wallpaper</strong>!</li>
                </ol>
              ) : (
                <ol className="space-y-2 rounded-[16px] bg-[#f3efe0] p-4 text-sm font-medium text-black">
                  <li><strong>1.</strong> Download <strong>LumenWall.exe</strong>.</li>
                  <li><strong>2.</strong> Double-click it once — zero PowerShell, zero setup wizard.</li>
                  <li><strong>3.</strong> Click <strong>Keep Wallpaper</strong> to save it on Desktop &amp; Lock Screen!</li>
                </ol>
              )}

              {downloadedOs && (
                <div className="flex items-center gap-2 rounded-[14px] bg-[#fff2b7] px-4 py-2.5 text-xs font-bold text-black">
                  <Loader2 className="h-4 w-4 animate-spin text-[#2668fd]" />
                  Waiting for {downloadedOs === 'mac' ? 'LumenWall' : 'LumenWall.exe'} to open — it connects automatically…
                </div>
              )}
            </div>
          )}
        </div>

        {statusMsg && (
          <div
            className={`mt-4 rounded-[14px] px-4 py-2.5 text-xs font-bold text-black ${
              statusKind === 'ok' ? 'bg-[#a7eb98]' : 'bg-[#ffcccd]'
            }`}
          >
            {statusMsg}
          </div>
        )}
      </div>
    </div>
  );
}

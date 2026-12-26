# LumenWall Studio — PRD & Atomic Verification Checklist

## Vision
**LumenWall** is an HD Glassmorphism Live Video Wallpaper Studio + Native Windows `WorkerW` Desktop Engine engineered around dark glassmorphism (`#07090F`, frosted smoked glass, cyan `#38BDF8` and violet `#8B5CF6` accents), mathematically seamless periodic loops, perceptual WCAG 2.1 icon legibility balancing, and a real local Windows desktop bridge.

## Stage 1: Foundation & Literature Grounding
- [x] Create project scaffold (React 18 + TypeScript + Vite + Tailwind CSS + `lucide-react` + Vitest)
- [x] Author `RESEARCH_REVIEW.md` documenting 11 verified papers (exact arXiv IDs/venues) and 3-gap-to-module matrix
- [x] Configure `.gitignore` (no bare `data/` or `lib/` entries so `src/data/` and `src/lib/` stay tracked)
- [x] Create `PRD.md` and `progress.txt`

## Stage 2: Core Engineering Engines (`src/lib/` & `src/data/`)
- [x] `src/types/studio.ts` — Shared TypeScript interfaces for presets, contrast metrics, loop analysis, exporter, and bridge
- [x] `src/data/presets.ts` — 6 real shader presets, curated marketplace shader packs, pricing tiers (`Free $0`, `Pro $7/mo or ₹299/mo`, `Creator Pro $19/mo`)
- [x] `src/data/researchPapers.ts` — Structured data for all 11 verified papers and 3 gap-to-module mappings
- [x] `src/lib/validation.ts` — Preset validation, clamping, safe URL checks, 80/20 creator revenue calculator
- [x] `src/lib/webglStudio.ts` — WebGL2 renderer with 6 real periodic (`t ∈ [0, 2π)`) GLSL fragment shaders, Eulerian sinusoidal photo warp mode, `preserveDrawingBuffer: true`, proper cleanup, and graceful 2D Canvas fallback
- [x] `src/lib/contrastAnalyzer.ts` — Real WCAG 2.1 relative luminance & contrast ratio sampler over desktop icon column and taskbar safe zones + `computeAutoBalanceScrim` solver (targeting ≥ 4.5:1)
- [x] `src/lib/loopAnalyzer.ts` — Real video keyframe extraction, pairwise RGB/luminance MSE similarity matrix, optimal loop window finder `[start, end]`, cosine cross-fade weights
- [x] `src/lib/videoExporter.ts` — Real `canvas.captureStream()` + `MediaRecorder` (`video/webm;codecs=vp9` with `vp8` fallback) HD exporter (`1280×720` / `1920×1080`, 30/60fps) for exact seamless loop duration
- [x] `src/lib/companionBridge.ts` — Local bridge client (`http://127.0.0.1:47890`) + generator for pre-configured `lumenwall_engine.py` and `Install-LumenWall.ps1` downloads

## Stage 3: Studio UI (`src/components/`)
- [x] `src/index.css` — Dark glassmorphism design tokens (`#07090F`, aurora ambient glow, frosted blur panels, luminous borders, zero horizontal overflow)
- [x] `src/components/Navbar.tsx` — Navigation across Studio, Loop Lab, Marketplace, Research + "Set as Laptop Wallpaper" CTA
- [x] `src/components/StudioCanvas.tsx` — Live WebGL2 / Video / Photo canvas, toggleable Windows Desktop Preview overlay (icons + taskbar), optional Glass Clock HUD widget, live loop/FPS telemetry
- [x] `src/components/ControlPanel.tsx` — 6 shader switcher, frost blur, chromatic dispersion, refraction speed, loop period (`6s`/`8s`/`12s`), hue shift, mouse parallax, glass scrim opacity, live WCAG legibility badge + 1-click Auto-Balance Scrim, HD `.webm` exporter
- [x] `src/components/LoopOptimizerPanel.tsx` — Real `.mp4`/`.webm` upload + MSE heatmap + loop window selector + cosine cross-fade preview + real `.png`/`.jpg`/`.webp` photo upload with Eulerian fluid warp
- [x] `src/components/MarketplaceSection.tsx` — Curated shader packs (click loads straight into studio), pricing tiers, interactive 80/20 Creator Split revenue calculator
- [x] `src/components/ResearchViewer.tsx` — Interactive 11-paper viewer & gap-to-module mapping
- [x] `src/components/DesktopConnectModal.tsx` — Probes `http://127.0.0.1:47890/api/health`, live `/api/apply`, downloadable `lumenwall_engine.py` & `Install-LumenWall.ps1`, copyable PowerShell 1-liner, macOS/Linux notes

## Stage 4: Native Windows Desktop Engine (`desktop/`)
- [x] `desktop/lumenwall_engine.py` — Genuine Win32 `ctypes` (`Progman` → `0x052C` → `WorkerW` behind `SHELLDLL_DefView` → `SetParent`), Microsoft Edge `--app` embedding, `GetSystemPowerStatus` battery pause, `GetForegroundWindow` fullscreen pause, startup registry persistence (`HKCU\Software\Microsoft\Windows\CurrentVersion\Run`), CORS HTTP bridge (`127.0.0.1:47890`) with strict input validation & path-traversal rejection
- [x] `desktop/Install-LumenWall.ps1` — Installs into `%LOCALAPPDATA%\LumenWall`, registers startup, launches bridge
- [x] `desktop/tests/test_engine.py` — Non-mutating pytest suite covering config validation, power/fullscreen pause policies, path-traversal rejection, HTML generation, and HTTP endpoints

## Stage 5: Empirical Verification & Security Review
- [x] `tests/core.test.ts` — Frontend unit tests (WCAG luminance/contrast math, `computeAutoBalanceScrim`, `findBestLoopWindow`, preset validation, revenue split)
- [x] Run `npx tsc --noEmit` and `npm run build` (`vite build`)
- [x] Run frontend unit tests (`npm test` — 13/13 passed)
- [x] Run `python -m pytest desktop/tests/test_engine.py` (17/17 passed)
- [x] Run CodeRabbit review (rate limit recorded in `progress.txt`) & complete full manual security/XSS/memory-leak/a11y audit

## Stage 6: Release & Deployment
- [x] Verify clean `git status` (no `node_modules`, `dist`, `.vercel`, `__pycache__`, secrets)
- [x] Create GitHub repo `mylifeastanmay-hub/lumenwall-studio` and push `main`
- [x] Deploy production to Vercel (`vercel --prod --yes`) and verify HTTP 200 live URL

## Stage 7: Native Windows 11 24H2/25H2 Frameless GPU Wallpaper Engine (v2.0)
- [x] Upgrade `desktop/lumenwall_engine.py` to v2.0 with dual-generation Win32 embedding (`Progman -> SHELLDLL_DefView` for Win11 Build ≥26100 + classic `WorkerW` sibling for Win10/23H2)
- [x] Render all 6 periodic GLSL shaders natively via PyQt6 `QOpenGLWidget` (`#version 330 core` + `opengl32.glDrawArrays`) + OpenCV local video loop + non-OpenGL raster `QWidget` fallback (zero browser window, zero titlebar, zero taskbar button, `WS_EX_TRANSPARENT` click-through)
- [x] Support instant hot-swap over `POST /api/apply` + magic-byte-validated unique-filename `POST /api/upload-video` (80 MB cap)
- [x] Update `desktop/Install-LumenWall.ps1` to stop legacy Edge v1 popups, use sibling `pythonw.exe`, verify `PyQt6` + `cv2` with `$LASTEXITCODE`, and register clean startup
- [x] Update `DesktopConnectModal.tsx`, `companionBridge.ts`, and `types/studio.ts` for v2.0 status badge (`Win11 Progman` / `Win10 WorkerW` / `Progman Root` / `Desktop Host`)
- [x] Pass `pytest`, `npm test`, `tsc --noEmit`, `vite build`, remediate all CodeRabbit findings, push, redeploy, and verify live Win11 25H2 desktop attachment


## Stage 8: LumenWall v3.0 — True Dual-Layer OS Wallpaper Replacement + Standalone Desktop App + 35 Papers
- [x] Fix Win11 24H2/25H2 `WS_EX_NOREDIRECTIONBITMAP` DWM compositing invisibility using `WS_EX_LAYERED` + `SetLayeredWindowAttributes(hwnd, 0, 255, LWA_ALPHA)` + offscreen GLSL 330 core FBO renderer (`QOffscreenSurface` + `QOpenGLFramebufferObject`) + 3s Z-order watchdog pushing `WorkerW` behind canvas
- [x] Implement real Layer 1 Windows OS wallpaper replacement (`SystemParametersInfoW(SPI_SETDESKWALLPAPER, ...)`, one-time backup in `original_wallpaper.json`, crisp HD PNG keyframe rendering, 1-click Restore Original)
- [x] Build standalone Dark Glassmorphism PyQt6 Desktop App (`desktop/lumenwall_app.py`) with System Tray, local video picker, shader cards, sliders, Restore Original, and synced HTTP bridge
- [x] Update `desktop/Install-LumenWall.ps1` to install both engine + app, create Desktop & Start Menu shortcuts, verify `PyQt6` + `opencv-python-headless` + `Pillow` with `$LASTEXITCODE`, and support clean `-Uninstall`
- [x] Expand literature review (`RESEARCH_REVIEW.md` & `src/data/researchPapers.ts`) to 35 verified peer-reviewed papers and 5 gap-to-module mappings

## Stage 9: Win11 25H2 Native GDI Canvas Fix & 5-Pass Real On-Device Verification
- [x] Update `desktop/Install-LumenWall.ps1` to launch detached via WMI (`Invoke-CimMethod Win32_Process Create`) with `Start-Process` fallback
- [x] Empirically probe Win11 25H2 Build 26200 DWM compositing (`WS_EX_NOREDIRECTIONBITMAP` `Progman`) and switch Layer 2 to native Win32 `LumenWallLiveCanvasV3` (`WS_CHILD` + `WS_EX_LAYERED` + `LWA_ALPHA` + GDI `StretchDIBits`), restoring `paintEvent` fallback per CodeRabbit review
- [x] Pass 1: Detached persistence across shell calls, `http://127.0.0.1:47890/api/health`, OS wallpaper registry, `original_wallpaper.json`, `Progman` Z-order (`SHELLDLL_DefView` -> `LumenWallLiveCanvasV3` -> `WorkerW`), shortcuts
- [x] Pass 2: Real desktop screenshots (`1600×900`) & live motion diff (`BG_MEAN_DIFF=19.7251`, `99.68%` pixels changed) behind desktop icons
- [x] Pass 3: Live shader hot-swap (`obsidian-prism` → `solar-amber` `R>B` live & OS PNG → `aurora-veil` `B>R`)
- [x] Pass 4: Real local `.mp4` video loop playback behind desktop icons (`VIDEO_BG_MEAN_DIFF=58.3235`, `99.81%` pixels changed)
- [x] Pass 5: Pause / Resume / Restore Original OS Wallpaper / Re-Apply `obsidian-prism` round-trip + CodeRabbit review remediated

## Stage 10: LumenWall v4.0 — Zero-PowerShell Single-EXE Consumer Release (100% Free, Lock Screen, Eco Mode, Keep/Delete)
- [x] Remove Research tab and references from active website UI (`Navbar.tsx`, `App.tsx`); make all wallpapers 100% Free (`presets.ts`, `MarketplaceSection.tsx`); remove paid pricing tiers & revenue calculator
- [x] Simplify web UI to ONE download button (`LumenWall.exe`) + automatic video-to-background framing + `Keep Wallpaper` / `Delete Wallpaper` controls (`App.tsx`, `DesktopConnectModal.tsx`, `LoopOptimizerPanel.tsx`, `companionBridge.ts`)
- [x] Upgrade `desktop/lumenwall_engine.py` to v4.0.0: `BELOW_NORMAL_PRIORITY_CLASS`, `IsZoomed` occlusion pause (`window_covered`), `battery_saver` pause, adaptive 24/15 fps Eco mode, `640×360` FBO, 720p video cap, rotating `os_wallpaper_<uuid>.png`, WinRT Windows Lock Screen backup/set/restore, persistent `state.json`, `POST /api/keep`, `POST /api/delete`, `POST /api/upload-video?keep=1`
- [x] Upgrade `desktop/lumenwall_app.py` into self-installing single-EXE app (`%LOCALAPPDATA%\LumenWall\LumenWall.exe`, startup Run key via `exe_override`, `lumenwall://` protocol handler, Desktop & Start Menu shortcuts, single-instance guard, Keep/Delete UI)
- [x] Build `desktop/dist/LumenWall.exe` (92.45 MB) via `desktop/build_exe.py` (PyInstaller 6.22.3) and gitignore binaries
- [x] Pass `pytest` (25/25), `vitest` (13/13), `tsc --noEmit` (0 errors), `vite build` (232.88 kB JS)
- [x] Verify all 5 live hardware checks on built `LumenWall.exe` (self-install, Lock Screen + Desktop Keep, video upload Keep, 0.000s Eco CPU delta when covered, full Delete restore/cleanup)

## Stage 11: Native macOS `.dmg` Support & GitHub Actions Build
- [x] Add macOS desktop/startup/storage/window-level support in `desktop/lumenwall_engine.py` (`~/Library/Application Support/LumenWall`, `os.nice(5)`, `osascript` argv-safe wallpaper set/get, `LaunchAgents` plist, `kCGDesktopWindowLevel` NSWindow attach)
- [x] Add `.github/workflows/build-macos-dmg.yml` to build `LumenWall.app` + `LumenWall.dmg` on `macos-latest` and upload directly to GitHub Release `v4.0.0`
- [x] Add `.vercelignore` and update `.gitignore` for macOS build outputs (`*.dmg`, `desktop/dist-mac/`, `desktop/build-mac/`)
- [x] Add auto-detected Windows (`.exe`) & Mac (`.dmg`) download options with plain-English instructions in `companionBridge.ts`, `DesktopConnectModal.tsx`, `Navbar.tsx`, and `App.tsx`
- [x] Pass `pytest` (26/26), `vitest` (13/13), `tsc --noEmit` (0 errors), `vite build` (235.97 kB JS); manual security check completed (CodeRabbit CLI rate-limited: 33m reset)

## Stage 12: Direct Full-Video Wallpaper Selection (No Loop Slicing)
- [x] Remove MSE loop-window analysis, thumbnail strip, and `timeupdate` clamping from `LoopOptimizerPanel.tsx`, `StudioCanvas.tsx`, and `App.tsx`
- [x] Select uploaded `.mp4`/`.webm` straight from start to finish (0ms `URL.createObjectURL`), and auto-apply via `keepVideoWallpaper` immediately when the desktop app is connected

## Stage 13: Fix Frozen EXE/DMG `numpy`/`cv2` Video Decoder & Duplicate Video Pruning
- [x] Remove `unittest` and `pydoc` from PyInstaller exclusions in `desktop/build_exe.py` and `.github/workflows/build-macos-dmg.yml` (fixing `ModuleNotFoundError: No module named 'numpy.core.multiarray'` that silently broke `cv2` inside the frozen app)
- [x] Add `_open_video_capture()` (FFMPEG-first + fallback), `_is_cv2_ready()` exposed as `cv2_ready` in `/api/status`, fail-loud decode validation in `_apply_locked()`, `INTER_LINEAR` fast downscale + `cap.grab()` real-time 1.0× speed frame-skipping, and superseded `kept_*`/`active_*` video pruning in `engine.keep()`
- [x] Verify rebuilt `LumenWall.exe` loads `cv2.pyd` + `opencv_videoio_ffmpeg4130_64.dll`, decodes the user's real 4K MP4 (`kept_f57ea4915e1e.mp4`), prunes duplicate videos to 1 file, and renders the actual video frame to Desktop & Lock Screen
- [x] Republish fixed `LumenWall.exe` and `LumenWall.dmg` to GitHub Release `v4.0.0`

## Stage 14: "World of Play" Complete Website Redesign
- [x] Swap fonts & tokens to `Barlow Condensed` (900 uppercase display/manifesto), `Nunito Sans` (500/700 UI/body), `Nunito` (900 word sculpture), `#fff2b7` butter yellow, `#f3efe0` cream, `#00b351` green, `#a7eb98` mint, `#2668fd` blue, `#fd4401` orange-red, `#fdcb40` sun yellow, `#ffcccd` social pink
- [x] Build opaque flat-vector `src/components/PlayWorldArt.tsx` (clouds, hero play world arch/laptop/characters, capability emblems, white-rimmed poster stickers, outcome panorama, step face emblems, closing world character, monumental footer wordmark)
- [x] Rebuild `Navbar`, `StudioCanvas`, `ControlPanel`, `LoopOptimizerPanel`, `MarketplaceSection`, `DesktopConnectModal`, and full 7-chapter `App.tsx` keeping 100% of v4.0 studio, straight full-video, free gallery, `.exe`/`.dmg`, and Keep/Delete bridge features
- [x] Verify tests, TypeScript, Vite build, Vercel production deploy, and live desktop/mobile screenshots

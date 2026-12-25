# LumenWall Studio — PRD & Atomic Verification Checklist

## Vision
**LumenWall** is an HD Glassmorphism Live Video Wallpaper Studio + Native Windows `WorkerW` Desktop Engine engineered around dark glassmorphism (`#07090F`, frosted smoked glass, cyan `#38BDF8` and violet `#8B5CF6` accents), mathematically seamless periodic loops, perceptual WCAG 2.1 icon legibility balancing, and a real local Windows desktop bridge.

## Stage 1: Foundation & Literature Grounding
- [ ] Create project scaffold (React 18 + TypeScript + Vite + Tailwind CSS + `lucide-react` + Vitest)
- [ ] Author `RESEARCH_REVIEW.md` documenting 11 verified papers (exact arXiv IDs/venues) and 3-gap-to-module matrix
- [ ] Configure `.gitignore` (no bare `data/` or `lib/` entries so `src/data/` and `src/lib/` stay tracked)
- [ ] Create `PRD.md` and `progress.txt`

## Stage 2: Core Engineering Engines (`src/lib/` & `src/data/`)
- [ ] `src/types/studio.ts` — Shared TypeScript interfaces for presets, contrast metrics, loop analysis, exporter, and bridge
- [ ] `src/data/presets.ts` — 6 real shader presets, curated marketplace shader packs, pricing tiers (`Free $0`, `Pro $7/mo or ₹299/mo`, `Creator Pro $19/mo`)
- [ ] `src/data/researchPapers.ts` — Structured data for all 11 verified papers and 3 gap-to-module mappings
- [ ] `src/lib/validation.ts` — Preset validation, clamping, safe URL checks, 80/20 creator revenue calculator
- [ ] `src/lib/webglStudio.ts` — WebGL2 renderer with 6 real periodic (`t ∈ [0, 2π)`) GLSL fragment shaders, Eulerian sinusoidal photo warp mode, `preserveDrawingBuffer: true`, proper cleanup, and graceful 2D Canvas fallback
- [ ] `src/lib/contrastAnalyzer.ts` — Real WCAG 2.1 relative luminance & contrast ratio sampler over desktop icon column and taskbar safe zones + `computeAutoBalanceScrim` solver (targeting ≥ 4.5:1)
- [ ] `src/lib/loopAnalyzer.ts` — Real video keyframe extraction, pairwise RGB/luminance MSE similarity matrix, optimal loop window finder `[start, end]`, cosine cross-fade weights
- [ ] `src/lib/videoExporter.ts` — Real `canvas.captureStream()` + `MediaRecorder` (`video/webm;codecs=vp9` with `vp8` fallback) HD exporter (`1280×720` / `1920×1080`, 30/60fps) for exact seamless loop duration
- [ ] `src/lib/companionBridge.ts` — Local bridge client (`http://127.0.0.1:47890`) + generator for pre-configured `lumenwall_engine.py` and `Install-LumenWall.ps1` downloads

## Stage 3: Studio UI (`src/components/`)
- [ ] `src/index.css` — Dark glassmorphism design tokens (`#07090F`, aurora ambient glow, frosted blur panels, luminous borders, zero horizontal overflow)
- [ ] `src/components/Navbar.tsx` — Navigation across Studio, Loop Lab, Marketplace, Research + "Set as Laptop Wallpaper" CTA
- [ ] `src/components/StudioCanvas.tsx` — Live WebGL2 / Video / Photo canvas, toggleable Windows Desktop Preview overlay (icons + taskbar), optional Glass Clock HUD widget, live loop/FPS telemetry
- [ ] `src/components/ControlPanel.tsx` — 6 shader switcher, frost blur, chromatic dispersion, refraction speed, loop period (`6s`/`8s`/`12s`), hue shift, mouse parallax, glass scrim opacity, live WCAG legibility badge + 1-click Auto-Balance Scrim, HD `.webm` exporter
- [ ] `src/components/LoopOptimizerPanel.tsx` — Real `.mp4`/`.webm` upload + MSE heatmap + loop window selector + cosine cross-fade preview + real `.png`/`.jpg`/`.webp` photo upload with Eulerian fluid warp
- [ ] `src/components/MarketplaceSection.tsx` — Curated shader packs (click loads straight into studio), pricing tiers, interactive 80/20 Creator Split revenue calculator
- [ ] `src/components/ResearchViewer.tsx` — Interactive 11-paper viewer & gap-to-module mapping
- [ ] `src/components/DesktopConnectModal.tsx` — Probes `http://127.0.0.1:47890/api/health`, live `/api/apply`, downloadable `lumenwall_engine.py` & `Install-LumenWall.ps1`, copyable PowerShell 1-liner, macOS/Linux notes

## Stage 4: Native Windows Desktop Engine (`desktop/`)
- [ ] `desktop/lumenwall_engine.py` — Genuine Win32 `ctypes` (`Progman` → `0x052C` → `WorkerW` behind `SHELLDLL_DefView` → `SetParent`), Microsoft Edge `--app` embedding, `GetSystemPowerStatus` battery pause, `GetForegroundWindow` fullscreen pause, startup registry persistence (`HKCU\Software\Microsoft\Windows\CurrentVersion\Run`), CORS HTTP bridge (`127.0.0.1:47890`) with strict input validation & path-traversal rejection
- [ ] `desktop/Install-LumenWall.ps1` — Installs into `%LOCALAPPDATA%\LumenWall`, registers startup, launches bridge
- [ ] `desktop/tests/test_engine.py` — Non-mutating pytest suite covering config validation, power/fullscreen pause policies, path-traversal rejection, HTML generation, and HTTP endpoints

## Stage 5: Empirical Verification & Security Review
- [ ] `tests/core.test.ts` — Frontend unit tests (WCAG luminance/contrast math, `computeAutoBalanceScrim`, `findBestLoopWindow`, preset validation, revenue split)
- [ ] Run `npx tsc --noEmit` and `npm run build` (`vite build`)
- [ ] Run frontend unit tests (`npm test`)
- [ ] Run `python -m pytest desktop/tests/test_engine.py`
- [ ] Run CodeRabbit review (`coderabbit review --agent --uncommitted`) and remediate critical/major findings (or record rate limit & perform full manual security/XSS/memory-leak/a11y audit)

## Stage 6: Release & Deployment
- [ ] Verify clean `git status` (no `node_modules`, `dist`, `.vercel`, `__pycache__`, secrets)
- [ ] Create GitHub repo `mylifeastanmay-hub/lumenwall-studio` and push `main`
- [ ] Deploy production to Vercel (`vercel --prod --yes`) and verify HTTP 200 live URL

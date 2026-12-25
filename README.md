# LumenWall — HD Glassmorphism Live Video Wallpaper Studio

**LumenWall** is a dark glassmorphism WebGL2 live wallpaper studio paired with a native Windows `WorkerW` desktop engine. It combines mathematically seamless periodic GLSL shaders (`t ∈ [0, 2π)`), real-time WCAG 2.1 icon legibility balancing, browser-side MSE video loop-point optimization, Eulerian still-photo animation, real HD WebM export, and a local Windows companion bridge (`http://127.0.0.1:47890`).

## Features
- **6 Periodic WebGL2 GLSL Shaders** (with automatic 2D Canvas fallback):
  1. *Liquid Obsidian Prism*
  2. *Refractive Aurora Veil*
  3. *Kinetic Frosted Caustics*
  4. *Iridescent Silk Glass*
  5. *Solar Amber Refraction*
  6. *Deep Ocean Bokeh*
- **Real-Time WCAG 2.1 Icon Legibility Guard**: Samples actual canvas pixels across the desktop icon column and taskbar safe zones, emits live `AAA` / `AA` / `WARN` grades, and provides 1-click **Auto-Balance Scrim**.
- **Loop Lab (`.mp4`/`.webm` + Photo Upload)**:
  - Pairwise Rec.709 RGB/luminance MSE similarity matrix & optimal `[start, end]` loop window finder with equal-power cosine cross-fade preview.
  - Static photo upload (`.png`/`.jpg`/`.webp`) driven by an Eulerian sinusoidal displacement shader.
- **HD Seamless WebM Exporter**: `canvas.captureStream()` + `MediaRecorder` (`VP9` with `VP8` fallback) at `1280×720` or `1920×1080`, `30`/`60fps`.
- **Native Windows `WorkerW` Companion Engine (`desktop/`)**:
  - `Progman` → `0x052C` → `WorkerW` behind `SHELLDLL_DefView` → `SetParent` embedding fullscreen Microsoft Edge `--app` behind icons.
  - Auto-pauses on battery (`GetSystemPowerStatus`) and fullscreen apps/games (`GetForegroundWindow`).
  - `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` startup persistence + strictly validated CORS HTTP bridge (`127.0.0.1:47890`).
- **Marketplace & Research Viewer**: Curated packs that load directly into the Studio, `Free` / `Pro` / `Creator Pro` pricing with interactive 80/20 split calculator, and interactive viewer for [RESEARCH_REVIEW.md](./RESEARCH_REVIEW.md) (11 verified papers).

## Local Development
```powershell
npm install
npm run dev
```

## Verification
```powershell
npx tsc --noEmit
npm run build
npm test
python -m pytest desktop/tests/test_engine.py -v
```

## Native Windows Desktop Engine
```powershell
.\desktop\Install-LumenWall.ps1
```
Or run directly:
```powershell
python .\desktop\lumenwall_engine.py --bridge --url "https://lumenwall-studio.vercel.app/?wallpaper=1&shader=obsidian-prism"
```

## Research Basis
See [RESEARCH_REVIEW.md](./RESEARCH_REVIEW.md) for the complete 11-paper bibliography and gap-to-module matrix.

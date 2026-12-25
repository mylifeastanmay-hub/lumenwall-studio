# LumenWall Studio — Research Review & Gap-to-Module Matrix

> Grounding real-time HD glassmorphism wallpaper synthesis, seamless looping video curation, perceptual desktop icon legibility, and native Windows `WorkerW` power-aware playback in peer-reviewed computer graphics, video generation, optical flow, and perceptual quality literature.

## 1. Verified Bibliography (11 Papers)

1. **Schödl, A., Szeliski, R., Salesin, D. H., & Essa, I. (2000).** *Video Textures.* **ACM SIGGRAPH 2000** (Proceedings of the 27th Annual Conference on Computer Graphics and Interactive Techniques), pp. 489–498.
   - *Key Contribution:* Formalizes continuous, infinitely looping video playback via pairwise frame-similarity matrices ($L_2$ RGB distance + temporal dynamics) and transition probability optimization, plus cross-fade blending to mask residual discontinuities.
   - *LumenWall Relevance:* Direct mathematical foundation for our user-video loop-point optimizer (`src/lib/loopAnalyzer.ts`).

2. **Endo, Y., Kanamori, Y., & Kuriyama, S. (2019).** *Animating Landscape: Self-Supervised Learning of Decoupled Motion and Appearance for Single-Image Video Generation.* **ACM SIGGRAPH Asia 2019** — `arXiv:1910.07192`.
   - *Key Contribution:* Decouples static appearance from continuous motion fields (sky/water drift) to turn a single landscape photograph into a temporally coherent animated clip without requiring paired video supervision.
   - *LumenWall Relevance:* Motivates our single-photo living wallpaper mode that decouples pixel texture from continuous displacement fields.

3. **Holynski, A., Curless, B. L., Seitz, S. M., & Szeliski, R. (2021).** *Animating Pictures with Eulerian Motion Fields.* **IEEE/CVF CVPR 2021** — `arXiv:2011.15128`.
   - *Key Contribution:* Models continuous looping natural motion (water, clouds, mist) with a static Eulerian velocity field and symmetric splatting, enforcing natural periodicity without accumulating warping drift over long playback durations.
   - *LumenWall Relevance:* Directly inspires our static-photo Eulerian sinusoidal displacement shader/canvas warping (`src/lib/webglStudio.ts`) where displacement orbits smoothly over phase $t \in [0, 2\pi)$.

4. **Mahapatra, A., & Kulkarni, K. (2022).** *Controllable Animation of Fluid Elements in Still Images.* **IEEE/CVF CVPR 2022** — `arXiv:2112.03051`.
   - *Key Contribution:* Enables user-directed fluid flow speed, direction, and region control over still images using sparse motion priors and Eulerian integration.
   - *LumenWall Relevance:* Informs user-facing real-time controls for refraction speed, parallax response, and fluid warp amplitude.

5. **Hu, Y., Luo, C., & Chen, Z. (2022).** *Make It Move: Controllable Image-to-Video Generation with Text Descriptions.* **IEEE/CVF CVPR 2022** — `arXiv:2112.02815`.
   - *Key Contribution:* Demonstrates conditioned motion synthesis anchored to a reference frame so identity and color palette remain stable across generated motion.
   - *LumenWall Relevance:* Shapes our preset design philosophy: motion parameters evolve smoothly while preserving the user's chosen glassmorphism color harmony and contrast profile.

6. **Mahapatra, A., Siarohin, A., Lee, H.-Y., Tulyakov, S., & Zhu, J.-Y. (2023).** *Text-Guided Synthesis of Eulerian Cinemagraphs (Text2Cinemagraph).* **ACM SIGGRAPH Asia 2023** — `arXiv:2307.03190`.
   - *Key Contribution:* Combines semantic masking and Eulerian flow prediction to generate controllable, endlessly looping cinemagraphs from still imagery and text prompts.
   - *LumenWall Relevance:* Guides our separation of serene background glass flow from high-legibility foreground UI/HUD overlays (clock widget & icon safe zones).

7. **Bi, X., Yuan, J., Liu, B., Zhang, N., Li, R., Wang, Q., & Xu, M. (2025).** *Möbius: Text to Seamless Looping Video Generation via Latent Shift.* **SIGGRAPH / Preprint 2025** — `arXiv:2502.20307`.
   - *Key Contribution:* Achieves mathematically seamless looping video generation by shifting temporal latent context cyclically across the loop boundary so frame $N$ naturally transitions into frame $0$ without visible pop or drift.
   - *LumenWall Relevance:* Reinforces the strict periodic boundary condition $f(\theta + 2\pi) = f(\theta)$ enforced across all 6 GLSL fragment shaders (`src/lib/webglStudio.ts`) and our cosine cross-fade loop stitcher.

8. **Teed, Z., & Deng, J. (2020).** *RAFT: Recurrent All-Pairs Field Transforms for Optical Flow.* **ECCV 2020** — `arXiv:2003.12039`.
   - *Key Contribution:* Introduces high-accuracy dense optical flow estimation via multi-scale 4D correlation volumes and iterative GRU updates.
   - *LumenWall Relevance:* Documents the temporal coherence baseline and motivates why lightweight browser-side MSE matrices provide practical real-time loop search when full GPU optical-flow inference isn't locally installed.

9. **Zhang, R., Isola, P., Efros, A. A., Shechtman, E., & Wang, O. (2018).** *The Unreasonable Effectiveness of Deep Features as a Perceptual Metric (LPIPS).* **IEEE/CVF CVPR 2018** — `arXiv:1801.03924`.
   - *Key Contribution:* Shows deep feature distances align dramatically better with human perceptual similarity than raw pixel errors alone, framing the importance of perceptual evaluation for synthesized imagery.
   - *LumenWall Relevance:* Contextualizes our perceptual evaluation layer and motivates prioritizing luminance-aware weighting ($0.2126 R + 0.7152 G + 0.0722 B$) over unweighted channel sums when assessing seam visibility and foreground legibility.

10. **Ding, K., Ma, K., Wang, S., & Simoncelli, E. P. (2020).** *Image Quality Assessment: Unifying Structure and Texture Similarity (DISTS).* **IEEE Transactions on Pattern Analysis and Machine Intelligence (TPAMI)** — `arXiv:2004.07728`.
    - *Key Contribution:* Unifies structural fidelity and texture similarity for perceptual quality evaluation under spatial shifts and natural texture variations.
    - *LumenWall Relevance:* Informs our frosted-glass aesthetics and export quality defaults (`1280×720` / `1920×1080`, VP9/VP8 encoding with high bitrate target) so soft gradients avoid harsh banding artifacts.

11. **Li, Z., Aaron, A., Katsavounidis, I., Moorthy, A., & Manoharan, M. (Netflix Research, 2016–2018).** *Toward A Practical Perceptual Video Quality Metric (VMAF).* **Netflix Tech Blog / Open-Source Video Quality Assessment.**
    - *Key Contribution:* Combines multi-feature perceptual metrics (VIF, DLM, motion) into a practical score for streaming/encoded video quality evaluation.
    - *LumenWall Relevance:* Guides our HD exporter bitrate scaling (`6 Mbps` at 720p, `12 Mbps` at 1080p) and framerate options (`30fps` / `60fps`) to preserve smooth glassmorphism gradients during live playback and download.

---

## 2. Research Gap → Engineering Module Matrix

| # | Documented Research Gap | Why Existing Tools Fail | LumenWall Engineering Solution | Concrete Module(s) |
|---|---|---|---|---|
| **1** | **Loop Seam Pop & Drift** | Most live wallpaper generators render non-periodic noise (`sin(t * 0.7)`, drifting UV offsets) or naively cut user videos at arbitrary timestamps, producing a jarring visual jump every loop cycle. | **Dual Seamless Guarantee:** (a) All 6 procedural GLSL shaders evaluate strictly periodic trigonometric phase orbits `t = 2π * (elapsed / period)` so `f(0) === f(period)` mathematically. (b) User-uploaded videos run a real canvas-keyframe pairwise RGB/luminance MSE similarity matrix to locate the lowest-cost `[start, end]` loop window, paired with a cosine cross-fade blend curve. | `src/lib/webglStudio.ts`<br>`src/lib/loopAnalyzer.ts`<br>`src/components/LoopOptimizerPanel.tsx` |
| **2** | **Icon Legibility Behind Moving Glass Video** | Generative video and shader research optimizes frame aesthetics and motion realism in isolation, ignoring the OS desktop constraint: white icon labels and taskbar glyphs disappear when bright caustic highlights sweep behind them. | **Real-Time Perceptual Contrast Guard:** Samples actual rendered canvas pixels inside the left desktop icon column and bottom taskbar safe zones, computes WCAG 2.1 relative luminance and contrast ratio against crisp `#F8FAFC` desktop labels, emits `AAA` / `AA` / `WARN` badges, and provides a 1-click **Auto-Balance Scrim** solver that sets the exact scrim opacity needed for ≥ 4.5:1 contrast. | `src/lib/contrastAnalyzer.ts`<br>`src/components/StudioCanvas.tsx`<br>`src/components/ControlPanel.tsx` |
| **3** | **Browser Sandbox & Laptop Battery Drain** | Web-based wallpaper studios cannot place live video behind native desktop icons, and naive Electron/Chromium wallpaper hosts keep burning GPU cycles during unplugged battery use or fullscreen games. | **Native Windows `WorkerW` Companion Engine:** Uses genuine Win32 `ctypes` (`Progman` → `0x052C` → `WorkerW` behind `SHELLDLL_DefView` → `SetParent`) to embed fullscreen Microsoft Edge `--app` behind icons. Runs a background monitor polling `GetSystemPowerStatus` (auto-pause on battery) and `GetForegroundWindow` (auto-pause during fullscreen apps/games), supports `HKCU\...\Run` startup persistence, and exposes a strictly validated local HTTP bridge (`127.0.0.1:47890`). | `desktop/lumenwall_engine.py`<br>`desktop/Install-LumenWall.ps1`<br>`src/lib/companionBridge.ts`<br>`src/components/DesktopConnectModal.tsx` |

---

## 3. Limitations & Future Work
- Browser-side MSE similarity runs on downsampled keyframes (`48×27`) for instant responsiveness without blocking the main thread; future Pro builds can optionally run WebGPU optical-flow refinement (RAFT-style correlation) for complex camera-motion clips.
- Full LPIPS/DISTS/VMAF neural inference requires external model weights; LumenWall enforces perceptual luminance weighting and high-bitrate VP9 export in the browser today, while documenting VMAF/DISTS as offline benchmark targets.

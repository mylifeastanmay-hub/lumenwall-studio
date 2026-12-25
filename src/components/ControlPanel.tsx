import { useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  Monitor,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Wand2,
} from 'lucide-react';
import { SHADER_PRESETS } from '../data/presets';
import type {
  ContrastReport,
  ExportFps,
  ExportProgress,
  ExportResolution,
  LoopPeriodSec,
  StudioParams,
} from '../types/studio';
import { exportSeamlessLoopVideo } from '../lib/videoExporter';

interface ControlPanelProps {
  params: StudioParams;
  onChange: (patch: Partial<StudioParams>) => void;
  contrast: ContrastReport | null;
  photoImage: HTMLImageElement | null;
}

const PERIOD_OPTIONS: LoopPeriodSec[] = [6, 8, 12];

export function ControlPanel({
  params,
  onChange,
  contrast,
  photoImage,
}: ControlPanelProps) {
  const [resolution, setResolution] = useState<ExportResolution>('720p');
  const [fps, setFps] = useState<ExportFps>(30);
  const [exportState, setExportState] = useState<ExportProgress>({
    phase: 'idle',
    percent: 0,
    message: '',
  });
  const abortRef = useRef<AbortController | null>(null);

  const handleAutoBalance = () => {
    if (!contrast) return;
    onChange({ scrimOpacity: contrast.recommendedScrim });
  };

  const handleStartExport = async () => {
    const controller = new AbortController();
    abortRef.current = controller;
    await exportSeamlessLoopVideo({
      resolution,
      fps,
      params,
      photoImage,
      signal: controller.signal,
      onProgress: setExportState,
    });
    abortRef.current = null;
  };

  const handleCancelExport = () => {
    abortRef.current?.abort();
  };

  const isExporting = exportState.phase === 'recording' || exportState.phase === 'finalizing';
  const grade = contrast?.overallGrade ?? 'AA';

  const gradeStyles =
    grade === 'AAA'
      ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
      : grade === 'AA'
        ? 'border-sky-400/40 bg-sky-500/15 text-sky-200'
        : 'border-amber-400/50 bg-amber-500/15 text-amber-200';

  return (
    <div className="flex flex-col gap-4">
      {/* Shader Engine Selector */}
      <section className="glass-panel rounded-2xl p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-sky-300" />
            <h2 className="font-display text-sm font-semibold text-white">
              GLSL Shader Engine
            </h2>
          </div>
          <span className="font-mono-tech text-[10px] text-slate-400">t ∈ [0, 2π)</span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {SHADER_PRESETS.map((preset) => {
            const active = params.shaderId === preset.id && params.sourceMode === 'shader';
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onChange({ ...preset.params, sourceMode: 'shader' })}
                className={`group flex flex-col items-start rounded-xl border p-2.5 text-left transition ${
                  active
                    ? 'border-sky-400/60 bg-sky-500/15 shadow-[0_0_20px_rgba(56,189,248,0.18)]'
                    : 'border-white/10 bg-white/[0.03] hover:border-white/25 hover:bg-white/[0.06]'
                }`}
              >
                <span className="mb-1.5 flex w-full items-center justify-between">
                  <span
                    className="h-2.5 w-6 rounded-full"
                    style={{
                      background: `linear-gradient(90deg, ${preset.accentHex}, ${preset.secondaryHex})`,
                    }}
                  />
                  <span className="font-mono-tech text-[9px] text-slate-400">
                    {preset.params.loopPeriod}s
                  </span>
                </span>
                <span className="text-xs font-medium leading-tight text-white">
                  {preset.name}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Perceptual Contrast Guard (WCAG 2.1) */}
      <section className="glass-panel rounded-2xl p-4">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {grade === 'WARN' ? (
              <ShieldAlert className="h-4 w-4 text-amber-300" />
            ) : (
              <ShieldCheck className="h-4 w-4 text-emerald-300" />
            )}
            <h2 className="font-display text-sm font-semibold text-white">
              Icon Legibility (WCAG 2.1)
            </h2>
          </div>
          <span
            className={`rounded-lg border px-2 py-0.5 font-mono-tech text-[11px] font-semibold ${gradeStyles}`}
          >
            {grade} • {contrast ? `${contrast.overallRatio.toFixed(1)}:1` : '—'}
          </span>
        </div>

        <div className="mb-3 grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-2">
            <div className="text-[10px] text-slate-400">Icon Column</div>
            <div className="font-mono-tech text-sm font-semibold text-white">
              {contrast ? `${contrast.iconColumn.contrastRatio.toFixed(1)}:1` : '—'}
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-2">
            <div className="text-[10px] text-slate-400">Taskbar Zone</div>
            <div className="font-mono-tech text-sm font-semibold text-white">
              {contrast ? `${contrast.taskbar.contrastRatio.toFixed(1)}:1` : '—'}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleAutoBalance}
          disabled={!contrast}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-violet-400/45 bg-gradient-to-r from-sky-500/20 to-violet-500/25 px-3 py-2 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
        >
          <Wand2 className="h-3.5 w-3.5 text-sky-300" />
          Auto-Balance Scrim
          {contrast && (
            <span className="font-mono-tech text-[10px] text-sky-200">
              → {Math.round(contrast.recommendedScrim * 100)}%
            </span>
          )}
        </button>
      </section>

      {/* Optics & Motion Controls */}
      <section className="glass-panel rounded-2xl p-4">
        <h2 className="mb-3 font-display text-sm font-semibold text-white">
          Optical & Loop Parameters
        </h2>

        <div className="space-y-3">
          {/* Loop Period */}
          <div className="flex items-center justify-between">
            <label className="text-xs text-slate-300">Seamless Loop Period</label>
            <div className="flex gap-1">
              {PERIOD_OPTIONS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => onChange({ loopPeriod: sec })}
                  className={`rounded-lg border px-2.5 py-1 font-mono-tech text-[11px] transition ${
                    params.loopPeriod === sec
                      ? 'border-sky-400/60 bg-sky-500/20 text-white'
                      : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>

          <SliderRow
            label="Frost Blur"
            value={params.frostBlur}
            min={0}
            max={1}
            step={0.01}
            display={`${Math.round(params.frostBlur * 100)}%`}
            onChange={(v) => onChange({ frostBlur: v })}
          />
          <SliderRow
            label="Chromatic Dispersion"
            value={params.chromaticDispersion}
            min={0}
            max={1}
            step={0.01}
            display={`${Math.round(params.chromaticDispersion * 100)}%`}
            onChange={(v) => onChange({ chromaticDispersion: v })}
          />
          <SliderRow
            label="Refraction Speed"
            value={params.refractionSpeed}
            min={0.25}
            max={2.0}
            step={0.05}
            display={`${params.refractionSpeed.toFixed(2)}×`}
            onChange={(v) => onChange({ refractionSpeed: v })}
          />
          <SliderRow
            label="Hue Shift"
            value={params.hueShift}
            min={-180}
            max={180}
            step={1}
            display={`${Math.round(params.hueShift)}°`}
            onChange={(v) => onChange({ hueShift: v })}
          />
          <SliderRow
            label="Mouse Parallax"
            value={params.mouseParallax}
            min={0}
            max={1}
            step={0.01}
            display={`${Math.round(params.mouseParallax * 100)}%`}
            onChange={(v) => onChange({ mouseParallax: v })}
          />
          <SliderRow
            label="Glass Scrim Opacity"
            value={params.scrimOpacity}
            min={0}
            max={0.85}
            step={0.01}
            display={`${Math.round(params.scrimOpacity * 100)}%`}
            onChange={(v) => onChange({ scrimOpacity: v })}
          />

          {/* Overlay toggles */}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => onChange({ showDesktopOverlay: !params.showDesktopOverlay })}
              className={`flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-[11px] font-medium transition ${
                params.showDesktopOverlay
                  ? 'border-sky-400/50 bg-sky-500/15 text-white'
                  : 'border-white/10 bg-white/[0.03] text-slate-300'
              }`}
            >
              <Monitor className="h-3.5 w-3.5" />
              Desktop Overlay
            </button>
            <button
              type="button"
              onClick={() => onChange({ showClockHud: !params.showClockHud })}
              className={`flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-[11px] font-medium transition ${
                params.showClockHud
                  ? 'border-violet-400/50 bg-violet-500/15 text-white'
                  : 'border-white/10 bg-white/[0.03] text-slate-300'
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              Clock HUD
            </button>
          </div>
        </div>
      </section>

      {/* HD WebM Exporter */}
      <section className="glass-panel rounded-2xl p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-white">
            Export Seamless HD Loop
          </h2>
          <span className="font-mono-tech text-[10px] text-slate-400">VP9 / VP8 WebM</span>
        </div>

        <div className="mb-3 grid grid-cols-2 gap-2">
          <div className="flex gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1">
            {(['720p', '1080p'] as ExportResolution[]).map((res) => (
              <button
                key={res}
                type="button"
                onClick={() => setResolution(res)}
                className={`flex-1 rounded-lg py-1 font-mono-tech text-[11px] transition ${
                  resolution === res ? 'bg-sky-500/25 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {res}
              </button>
            ))}
          </div>
          <div className="flex gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1">
            {([30, 60] as ExportFps[]).map((rate) => (
              <button
                key={rate}
                type="button"
                onClick={() => setFps(rate)}
                className={`flex-1 rounded-lg py-1 font-mono-tech text-[11px] transition ${
                  fps === rate ? 'bg-violet-500/25 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {rate}fps
              </button>
            ))}
          </div>
        </div>

        {isExporting ? (
          <div className="space-y-2">
            <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-sky-400 to-violet-500 transition-all duration-150"
                style={{ width: `${exportState.percent}%` }}
              />
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
              <span className="truncate font-mono-tech">{exportState.message}</span>
              <button
                type="button"
                onClick={handleCancelExport}
                className="flex shrink-0 items-center gap-1 rounded-lg border border-rose-400/40 bg-rose-500/15 px-2 py-1 text-[10px] font-medium text-rose-200 hover:bg-rose-500/25"
              >
                <Square className="h-2.5 w-2.5" />
                Stop
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={handleStartExport}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-violet-500 px-4 py-2.5 text-xs font-semibold text-white shadow-cyan-glow transition hover:brightness-110"
          >
            <Download className="h-4 w-4" />
            Export {resolution} • {fps}fps ({params.loopPeriod}s)
          </button>
        )}

        {exportState.phase === 'done' && (
          <div className="mt-2.5 flex items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-200">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{exportState.message}</span>
          </div>
        )}
        {exportState.phase === 'error' && (
          <div className="mt-2.5 rounded-xl border border-rose-400/40 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-200">
            {exportState.message}
          </div>
        )}
      </section>
    </div>
  );
}

function SliderRow({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (value: number) => void;
}) {
  const sliderId = `slider-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <label htmlFor={sliderId} className="text-slate-300">
          {label}
        </label>
        <span className="font-mono-tech text-[11px] text-sky-200">{display}</span>
      </div>
      <input
        id={sliderId}
        type="range"
        className="lw-slider"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </div>
  );
}

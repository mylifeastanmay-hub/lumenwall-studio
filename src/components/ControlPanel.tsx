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

  const gradeClass =
    grade === 'AAA'
      ? 'bg-[#00b351] text-white'
      : grade === 'AA'
        ? 'bg-[#2668fd] text-white'
        : 'bg-[#fdcb40] text-black';

  return (
    <div className="flex flex-col gap-4">
      {/* Live Wallpaper Switcher */}
      <section className="rounded-[23.8px] bg-[#f3efe0] p-5">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#fd4401]" />
            <h3 className="font-rounded text-[18px] font-bold tracking-[-0.02em] text-black">
              Live Backgrounds
            </h3>
          </div>
          <span className="lw-tag">Free</span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {SHADER_PRESETS.map((preset) => {
            const active = params.shaderId === preset.id && params.sourceMode === 'shader';
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onChange({ ...preset.params, sourceMode: 'shader' })}
                className={`flex flex-col items-start rounded-[14px] p-3 text-left transition ${
                  active
                    ? 'bg-[#2668fd] text-white'
                    : 'bg-white text-black hover:bg-[#fff2b7]'
                }`}
              >
                <span
                  className="mb-2 h-2.5 w-8 rounded-full"
                  style={{
                    background: `linear-gradient(90deg, ${preset.accentHex}, ${preset.secondaryHex})`,
                  }}
                />
                <span className="text-xs font-bold leading-tight">{preset.name}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Icon Contrast Guard */}
      <section className="rounded-[23.8px] bg-[#f3efe0] p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {grade === 'WARN' ? (
              <ShieldAlert className="h-4 w-4 text-[#fd4401]" />
            ) : (
              <ShieldCheck className="h-4 w-4 text-[#00b351]" />
            )}
            <h3 className="font-rounded text-[17px] font-bold tracking-[-0.02em] text-black">
              Icon Readability
            </h3>
          </div>
          <span className={`rounded-[4.8px] px-2 py-1 text-[11px] font-bold uppercase ${gradeClass}`}>
            {grade} • {contrast ? `${contrast.overallRatio.toFixed(1)}:1` : '—'}
          </span>
        </div>

        <button
          type="button"
          onClick={handleAutoBalance}
          disabled={!contrast}
          className="lw-pill lw-pill-yellow h-[48px] w-full text-[15px]"
        >
          <Wand2 className="h-4 w-4" />
          Auto-Balance Darkness
          {contrast ? ` (${Math.round(contrast.recommendedScrim * 100)}%)` : ''}
        </button>
      </section>

      {/* Easy Sliders */}
      <section className="rounded-[23.8px] bg-[#f3efe0] p-5">
        <h3 className="mb-3 font-rounded text-[17px] font-bold tracking-[-0.02em] text-black">
          Tune the Look
        </h3>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-black">Motion Cycle</span>
            <div className="flex gap-1">
              {PERIOD_OPTIONS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => onChange({ loopPeriod: sec })}
                  className={`rounded-[47.6px] px-3 py-1 text-xs font-bold transition ${
                    params.loopPeriod === sec
                      ? 'bg-[#2668fd] text-white'
                      : 'bg-white text-black hover:bg-[#fff2b7]'
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>

          <SliderRow
            label="Soft Blur"
            value={params.frostBlur}
            min={0}
            max={1}
            step={0.01}
            display={`${Math.round(params.frostBlur * 100)}%`}
            onChange={(v) => onChange({ frostBlur: v })}
          />
          <SliderRow
            label="Color Split"
            value={params.chromaticDispersion}
            min={0}
            max={1}
            step={0.01}
            display={`${Math.round(params.chromaticDispersion * 100)}%`}
            onChange={(v) => onChange({ chromaticDispersion: v })}
          />
          <SliderRow
            label="Speed"
            value={params.refractionSpeed}
            min={0.25}
            max={2.0}
            step={0.05}
            display={`${params.refractionSpeed.toFixed(2)}×`}
            onChange={(v) => onChange({ refractionSpeed: v })}
          />
          <SliderRow
            label="Color Shift"
            value={params.hueShift}
            min={-180}
            max={180}
            step={1}
            display={`${Math.round(params.hueShift)}°`}
            onChange={(v) => onChange({ hueShift: v })}
          />
          <SliderRow
            label="Dark Tint"
            value={params.scrimOpacity}
            min={0}
            max={0.85}
            step={0.01}
            display={`${Math.round(params.scrimOpacity * 100)}%`}
            onChange={(v) => onChange({ scrimOpacity: v })}
          />

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => onChange({ showDesktopOverlay: !params.showDesktopOverlay })}
              className={`flex items-center justify-center gap-1.5 rounded-[47.6px] px-3 py-2.5 text-xs font-bold transition ${
                params.showDesktopOverlay ? 'bg-[#00b351] text-white' : 'bg-white text-black'
              }`}
            >
              <Monitor className="h-3.5 w-3.5" />
              Icons
            </button>
            <button
              type="button"
              onClick={() => onChange({ showClockHud: !params.showClockHud })}
              className={`flex items-center justify-center gap-1.5 rounded-[47.6px] px-3 py-2.5 text-xs font-bold transition ${
                params.showClockHud ? 'bg-[#fd4401] text-white' : 'bg-white text-black'
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              Clock
            </button>
          </div>
        </div>
      </section>

      {/* Export Video File */}
      <section className="rounded-[23.8px] bg-[#f3efe0] p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-rounded text-[17px] font-bold tracking-[-0.02em] text-black">
            Save Video File
          </h3>
          <span className="lw-tag">WebM</span>
        </div>

        <div className="mb-3 grid grid-cols-2 gap-2">
          <div className="flex gap-1 rounded-[47.6px] bg-white p-1">
            {(['720p', '1080p'] as ExportResolution[]).map((res) => (
              <button
                key={res}
                type="button"
                onClick={() => setResolution(res)}
                className={`flex-1 rounded-[47.6px] py-1 text-xs font-bold transition ${
                  resolution === res ? 'bg-[#2668fd] text-white' : 'text-black'
                }`}
              >
                {res}
              </button>
            ))}
          </div>
          <div className="flex gap-1 rounded-[47.6px] bg-white p-1">
            {([30, 60] as ExportFps[]).map((rate) => (
              <button
                key={rate}
                type="button"
                onClick={() => setFps(rate)}
                className={`flex-1 rounded-[47.6px] py-1 text-xs font-bold transition ${
                  fps === rate ? 'bg-[#fd4401] text-white' : 'text-black'
                }`}
              >
                {rate}fps
              </button>
            ))}
          </div>
        </div>

        {isExporting ? (
          <div className="space-y-2">
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-white">
              <div
                className="h-full rounded-full bg-[#2668fd] transition-all duration-150"
                style={{ width: `${exportState.percent}%` }}
              />
            </div>
            <div className="flex items-center justify-between gap-2 text-xs font-bold text-black">
              <span className="truncate">{exportState.message}</span>
              <button
                type="button"
                onClick={handleCancelExport}
                className="inline-flex items-center gap-1 rounded-[47.6px] bg-[#fd4401] px-3 py-1 text-xs text-white"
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
            className="lw-pill lw-pill-blue h-[50px] w-full text-[15px]"
          >
            <Download className="h-4 w-4" />
            Export {resolution} • {fps}fps
          </button>
        )}

        {exportState.phase === 'done' && (
          <div className="mt-2.5 flex items-center gap-1.5 rounded-[12px] bg-[#a7eb98] px-3 py-2 text-xs font-bold text-black">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#00b351]" />
            <span className="truncate">{exportState.message}</span>
          </div>
        )}
        {exportState.phase === 'error' && (
          <div className="mt-2.5 rounded-[12px] bg-[#ffcccd] px-3 py-2 text-xs font-bold text-black">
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
      <div className="flex items-center justify-between text-xs font-bold text-black">
        <label htmlFor={sliderId}>{label}</label>
        <span className="text-[#2668fd]">{display}</span>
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

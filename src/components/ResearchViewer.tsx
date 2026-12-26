import { useState } from 'react';
import { BookOpen, Code2, FileText, Layers } from 'lucide-react';
import { RESEARCH_GAPS, RESEARCH_PAPERS } from '../data/researchPapers';
import type { ResearchPaper } from '../types/studio';

const TAG_FILTERS: Array<'All' | ResearchPaper['gapTag']> = [
  'All',
  'Loop Seam',
  'Eulerian Motion',
  'Optical Flow & VFI',
  'Diffusion & 3D',
  'Perceptual Quality',
  'OS Compositing & Power',
];

export function ResearchViewer() {
  const [selectedTag, setSelectedTag] = useState<'All' | ResearchPaper['gapTag']>('All');

  const visiblePapers =
    selectedTag === 'All'
      ? RESEARCH_PAPERS
      : RESEARCH_PAPERS.filter((p) => p.gapTag === selectedTag);

  return (
    <div className="space-y-6">
      {/* Banner */}
      <section className="glass-panel rounded-2xl p-5 sm:p-6">
        <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-violet-400/35 bg-violet-500/15 px-2.5 py-0.5 font-mono-tech text-[10px] font-semibold text-violet-200">
          <BookOpen className="h-3 w-3" />
          RESEARCH_REVIEW.md • {RESEARCH_PAPERS.length} Verified Papers • {RESEARCH_GAPS.length} Gaps Solved
        </div>
        <h2 className="font-display text-2xl font-bold text-white">
          Peer-Reviewed Graphics, Diffusion, Perceptual Quality &amp; OS Compositing Foundation
        </h2>
        <p className="mt-1.5 max-w-3xl text-sm text-slate-300">
          Every core module in LumenWall maps directly to documented gaps across seamless looping synthesis, Eulerian still-image animation, optical flow, and perceptual video quality metrics.
        </p>
      </section>

      {/* Gap-to-Module Matrix */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {RESEARCH_GAPS.map((gap) => (
          <article key={gap.gapNumber} className="glass-panel flex flex-col rounded-2xl p-5">
            <div className="mb-2 flex items-center justify-between">
              <span className="rounded-lg border border-sky-400/40 bg-sky-500/15 px-2 py-0.5 font-mono-tech text-[10px] font-semibold text-sky-200">
                GAP #{gap.gapNumber}
              </span>
              <span className="font-mono-tech text-[10px] text-slate-400">
                Papers: {gap.paperIds.map((id) => `[${id}]`).join(' ')}
              </span>
            </div>
            <h3 className="font-display text-base font-bold text-white">{gap.title}</h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-300">
              <strong className="text-amber-200">Gap:</strong> {gap.problem}
            </p>
            <p className="mt-2 flex-1 text-xs leading-relaxed text-slate-200">
              <strong className="text-emerald-300">LumenWall Fix:</strong> {gap.solution}
            </p>
            <div className="mt-4 flex flex-wrap gap-1.5 border-t border-white/10 pt-3">
              {gap.modules.map((mod) => (
                <span
                  key={mod}
                  className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono-tech text-[10px] text-sky-200"
                >
                  <Code2 className="h-2.5 w-2.5" />
                  {mod}
                </span>
              ))}
            </div>
          </article>
        ))}
      </section>

      {/* Filterable 35-Paper Bibliography */}
      <section className="glass-panel rounded-2xl p-5">
        <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-sky-300" />
            <h3 className="font-display text-lg font-bold text-white">
              Verified Bibliography ({visiblePapers.length} / {RESEARCH_PAPERS.length})
            </h3>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {TAG_FILTERS.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setSelectedTag(tag)}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                  selectedTag === tag
                    ? 'border-sky-400/55 bg-sky-500/20 text-white'
                    : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/10'
                }`}
              >
                {tag}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {visiblePapers.map((paper) => (
            <div
              key={paper.id}
              className="rounded-xl border border-white/10 bg-white/[0.03] p-4 transition hover:border-white/25"
            >
              <div className="mb-1.5 flex items-start justify-between gap-2">
                <span className="font-mono-tech text-[11px] font-semibold text-sky-300">
                  [{paper.id}] {paper.identifier}
                </span>
                <span className="shrink-0 rounded-md border border-violet-400/30 bg-violet-500/15 px-1.5 py-0.5 font-mono-tech text-[9px] text-violet-200">
                  {paper.gapTag}
                </span>
              </div>
              <h4 className="font-display text-sm font-semibold text-white">{paper.title}</h4>
              <div className="mt-0.5 text-[11px] text-slate-400">
                {paper.authors} ({paper.year}) — {paper.venue}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-300">{paper.contribution}</p>
              <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-[#07090F]/55 px-2.5 py-1.5 text-[11px] text-sky-100">
                <Layers className="mt-0.5 h-3 w-3 shrink-0 text-sky-300" />
                <span>{paper.lumenwallRole}</span>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

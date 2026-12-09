import React from 'react';
import type { ReaVoiceAnalysis } from '@home-stock/shared';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Eye,
  GitBranch,
  RotateCcw,
  Sparkles,
  Terminal,
} from 'lucide-react';

interface Props {
  analysis: ReaVoiceAnalysis;
  onConfirmExecute?: (analysis: ReaVoiceAnalysis) => void;
  onUndo?: (analysis: ReaVoiceAnalysis) => void;
  compact?: boolean;
}

export const ReaProvenanceCard: React.FC<Props> = ({
  analysis,
  onConfirmExecute,
  onUndo,
  compact = false,
}) => {
  const { observation, derivation, inference } = analysis;
  const confPct = Math.round(inference.confidence * 100);
  const confColor =
    confPct >= 85
      ? 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30'
      : confPct >= 65
        ? 'text-amber-400 bg-amber-500/15 border-amber-500/30'
        : 'text-rose-400 bg-rose-500/15 border-rose-500/30';

  return (
    <div className="rounded-2xl border border-white/10 bg-[#111815]/90 p-4 shadow-xl backdrop-blur-md">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
              <Sparkles className="h-3 w-3" />
              REA Provenance
            </span>
            <span className="font-mono-num text-[11px] text-zinc-400">{analysis.command_id}</span>
            <span className={`rounded-full border px-2 py-0.5 font-mono-num text-[11px] font-semibold ${confColor}`}>
              {confPct}% confidence
            </span>
          </div>
          <p className="text-sm font-medium text-zinc-100">{inference.summary}</p>
        </div>

        <div className="flex items-center gap-2">
          {analysis.executed ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-semibold text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Executed
            </span>
          ) : inference.intent !== 'unknown' && onConfirmExecute ? (
            <button
              onClick={() => onConfirmExecute(analysis)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400"
            >
              Confirm & Run
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : null}

          {analysis.executed && analysis.undo_endpoint && onUndo && (
            <button
              onClick={() => onUndo(analysis)}
              className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10"
              title="Undo this Grocy transaction"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Undo
            </button>
          )}
        </div>
      </div>

      {/* Ambiguity Alert */}
      {inference.ambiguities.length > 0 && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div>
            {inference.ambiguities.map((a, idx) => (
              <p key={idx}>{a}</p>
            ))}
          </div>
        </div>
      )}

      {/* 3-Stage Provenance Grid */}
      {!compact && (
        <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-3">
          {/* 01 Observation */}
          <div className="rounded-xl border border-white/8 bg-black/25 p-3">
            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              <Eye className="h-3.5 w-3.5 text-sky-400" />
              01 Observation
            </div>
            <p className="text-xs italic text-zinc-200">"{observation.raw_transcript}"</p>
            <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] text-zinc-400">
              <span className="rounded bg-white/5 px-1.5 py-0.5 font-mono-num">{observation.source}</span>
              <span className="rounded bg-white/5 px-1.5 py-0.5 font-mono-num">lang:{observation.language}</span>
              {observation.whisper_model && (
                <span className="rounded bg-white/5 px-1.5 py-0.5 font-mono-num">{observation.whisper_model}</span>
              )}
            </div>
          </div>

          {/* 02 Derivation */}
          <div className="rounded-xl border border-white/8 bg-black/25 p-3">
            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              <GitBranch className="h-3.5 w-3.5 text-violet-400" />
              02 Derivation
            </div>
            <div className="space-y-1 text-xs text-zinc-300">
              <div className="flex justify-between">
                <span className="text-zinc-500">Qty / Unit:</span>
                <span className="font-mono-num">
                  {derivation.quantity ?? '1 (default)'} {derivation.unit_match?.name ?? ''}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Location:</span>
                <span>{derivation.location_match?.name ?? 'Default'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Best Before:</span>
                <span className="font-mono-num">{derivation.date_match?.iso_date ?? 'Product default'}</span>
              </div>
              {derivation.entity_candidates[0] && (
                <div className="flex justify-between">
                  <span className="text-zinc-500">Entity:</span>
                  <span className="text-emerald-300">
                    {derivation.entity_candidates[0].name} ({Math.round(derivation.entity_candidates[0].score * 100)}%)
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* 03 Inference & Grocy Route */}
          <div className="rounded-xl border border-white/8 bg-black/25 p-3">
            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              <Cpu className="h-3.5 w-3.5 text-emerald-400" />
              03 Grocy Action
            </div>
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1 rounded bg-emerald-500/10 px-2 py-0.5 font-mono-num text-[11px] text-emerald-300">
                <Terminal className="h-3 w-3" />
                {inference.http_method} {inference.grocy_endpoint || 'N/A'}
              </div>
              <pre className="max-h-20 overflow-auto rounded bg-black/40 p-1.5 font-mono-num text-[10px] text-zinc-400">
                {JSON.stringify(inference.payload, null, 2)}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

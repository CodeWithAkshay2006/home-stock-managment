import React from 'react';
import type { ReaSystemMap } from '@home-stock/shared';
import { Cpu, Database, Layers, Mic, ShieldCheck, Sparkles, Terminal } from 'lucide-react';
import { ReaProvenanceCard } from './ReaProvenanceCard';

interface Props {
  systemMap: ReaSystemMap | null;
}

export const ReaSystemMapView: React.FC<Props> = ({ systemMap }) => {
  if (!systemMap) {
    return (
      <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-12 text-center text-sm text-zinc-400">
        Loading REA System Map...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Architecture Header */}
      <div className="rounded-3xl border border-emerald-500/20 bg-gradient-to-br from-emerald-950/35 via-[#0e1512] to-[#0a0f0d] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
              <Sparkles className="h-3.5 w-3.5" />
              REA Fast-Understanding Architecture
            </span>
            <h2 className="mt-2 font-display text-3xl text-white">
              Grocy + Whisper + REA Provenance
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-zinc-400">
              Every action in Grocy Studio flows inward through evidence-backed layers: raw audio/text
              Observation, structured entity & unit Derivation, fail-closed Inference, and an auditable
              Grocy OpenAPI transaction with 1-click Undo.
            </p>
          </div>
          <div className="flex gap-3">
            <div className="rounded-2xl border border-white/10 bg-black/35 px-4 py-3 text-center">
              <p className="font-mono-num text-2xl font-bold text-emerald-300">
                {systemMap.implemented_endpoints_count}
              </p>
              <p className="text-[11px] text-zinc-400">Active API Routes</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/35 px-4 py-3 text-center">
              <p className="font-mono-num text-2xl font-bold text-sky-300">
                {systemMap.grocy_openapi_total_paths}
              </p>
              <p className="text-[11px] text-zinc-400">Grocy Spec Paths</p>
            </div>
          </div>
        </div>

        {/* 3-Pillar Cards */}
        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-white/10 bg-black/30 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Database className="h-4 w-4 text-emerald-400" />
              1. Grocy Core Ledger
            </div>
            <p className="mt-1.5 text-xs text-zinc-400">
              SQLite FIFO stock lots, best-before tracking, shopping auto-fill, recipe fulfillment,
              chores, batteries, tasks & undoable stock journal.
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {Object.entries(systemMap.database_counts).map(([tbl, cnt]) => (
                <span
                  key={tbl}
                  className="rounded-lg border border-white/8 bg-white/5 px-2 py-0.5 font-mono-num text-[10px] text-zinc-300"
                >
                  {tbl}: {cnt}
                </span>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-black/30 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Mic className="h-4 w-4 text-sky-400" />
              2. OpenAI Whisper Bridge
            </div>
            <p className="mt-1.5 text-xs text-zinc-400">
              Wired directly to workspace <code className="text-zinc-200">whisper/</code> + FFmpeg,
              with hybrid browser Web Speech fallback for instant zero-latency dictation.
            </p>
            <div className="mt-3 space-y-1 font-mono-num text-[11px] text-zinc-300">
              <div>repo_found: {String(systemMap.whisper.whisper_repo_found)}</div>
              <div>ffmpeg: {String(systemMap.whisper.ffmpeg_available)}</div>
              <div>torch_local: {String(systemMap.whisper.torch_available)}</div>
              <div>mode: {systemMap.whisper.active_mode}</div>
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-black/30 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <ShieldCheck className="h-4 w-4 text-violet-400" />
              3. REA Provenance Guard
            </div>
            <p className="mt-1.5 text-xs text-zinc-400">
              Separates Observation, Derivation, and Inference. Never silently guesses on ambiguous
              commands — surfaces candidate scores and exact Grocy endpoints.
            </p>
            <div className="mt-3 flex items-center gap-2 text-xs text-emerald-300">
              <Layers className="h-4 w-4" />
              {systemMap.recent_provenance_logs.length} audited voice traces stored
            </div>
          </div>
        </div>
      </div>

      {/* Endpoint Inventory */}
      <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-5">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
          <Terminal className="h-4 w-4 text-emerald-400" />
          Live Backend Endpoints ({systemMap.implemented_endpoints_count})
        </h3>
        <div className="flex flex-wrap gap-1.5">
          {systemMap.implemented_endpoints.map((ep) => (
            <span
              key={ep}
              className="rounded-lg border border-white/10 bg-black/35 px-2.5 py-1 font-mono-num text-[11px] text-zinc-300"
            >
              {ep}
            </span>
          ))}
        </div>
      </div>

      {/* Recent REA Voice Provenance Logs */}
      <div className="space-y-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
          <Cpu className="h-4 w-4 text-violet-400" />
          Recent REA Command Provenance Stream
        </h3>
        {systemMap.recent_provenance_logs.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6 text-xs text-zinc-500">
            No voice commands executed yet. Open the Whisper Voice Studio to test a command!
          </div>
        ) : (
          systemMap.recent_provenance_logs.map((log) => (
            <ReaProvenanceCard key={log.command_id} analysis={log} />
          ))
        )}
      </div>
    </div>
  );
};

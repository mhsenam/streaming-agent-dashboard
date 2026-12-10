"use client";

import type { RunSummary } from "@/lib/agent";
import { formatTokens } from "@/lib/agent";

export default function RunHistory({
  runs,
  onSelect,
  onClear,
}: {
  runs: RunSummary[];
  onSelect: (run: RunSummary) => void;
  onClear: () => void;
}) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
      <div className="flex items-baseline justify-between">
        <h2 className="font-semibold">Run history</h2>
        {runs.length > 0 && (
          <button onClick={onClear} className="text-xs text-zinc-400 underline hover:text-zinc-200">
            Clear
          </button>
        )}
      </div>
      {runs.length === 0 ? (
        <p className="mt-3 text-sm text-zinc-400">
          No runs yet. Your completed runs will be listed here (stored locally in your browser).
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {runs.map((run) => (
            <li key={run.id}>
              <button
                onClick={() => onSelect(run)}
                className="w-full rounded-lg border border-zinc-800 bg-zinc-800/40 p-3 text-left hover:border-zinc-600"
              >
                <span className="block truncate text-sm font-medium">{run.prompt}</span>
                <span className="mt-1 block text-xs text-zinc-400">
                  {run.mode === "mock" ? "🧪 mock" : "⚡ live"} · {run.status} ·{" "}
                  {run.stepCount} steps · {formatTokens(run.totalTokens)} tok
                  {run.durationMs ? ` · ${(run.durationMs / 1000).toFixed(1)}s` : ""}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

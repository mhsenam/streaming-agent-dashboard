"use client";

import type { TokenUsage } from "@/lib/agent";
import { TOKEN_BUDGET, formatTokens } from "@/lib/agent";

export default function TokenMeter({ usage }: { usage: TokenUsage }) {
  const pct = Math.min(100, Math.round((usage.totalTokens / TOKEN_BUDGET) * 100));
  const bar = pct > 90 ? "bg-red-500" : pct > 70 ? "bg-amber-500" : "bg-emerald-500";
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
      <div className="flex items-baseline justify-between">
        <h2 className="font-semibold">Token usage</h2>
        <span className="text-sm text-zinc-400">
          {formatTokens(usage.totalTokens)} / {formatTokens(TOKEN_BUDGET)} ({pct}%)
        </span>
      </div>
      <div className="mt-3 h-3 overflow-hidden rounded-full bg-zinc-800">
        <div className={`h-full transition-all ${bar}`} style={{ width: `${pct}%` }} />
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center text-sm">
        <div className="rounded-lg bg-zinc-800/60 p-2">
          <dt className="text-zinc-400">Input</dt>
          <dd className="font-mono font-semibold">{formatTokens(usage.inputTokens)}</dd>
        </div>
        <div className="rounded-lg bg-zinc-800/60 p-2">
          <dt className="text-zinc-400">Output</dt>
          <dd className="font-mono font-semibold">{formatTokens(usage.outputTokens)}</dd>
        </div>
        <div className="rounded-lg bg-zinc-800/60 p-2">
          <dt className="text-zinc-400">Total</dt>
          <dd className="font-mono font-semibold">{formatTokens(usage.totalTokens)}</dd>
        </div>
      </dl>
    </div>
  );
}

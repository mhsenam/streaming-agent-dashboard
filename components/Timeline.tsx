"use client";

import type { AgentStep } from "@/lib/agent";
import { formatLatency, formatTokens } from "@/lib/agent";

const KIND_STYLE: Record<AgentStep["kind"], string> = {
  thinking: "border-violet-400/40 bg-violet-400/10 text-violet-200",
  "tool-call": "border-amber-400/40 bg-amber-400/10 text-amber-200",
  "tool-result": "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
  answer: "border-sky-400/40 bg-sky-400/10 text-sky-200",
};

const KIND_ICON: Record<AgentStep["kind"], string> = {
  thinking: "💭",
  "tool-call": "🔧",
  "tool-result": "✅",
  answer: "💬",
};

export default function Timeline({
  steps,
  streaming,
}: {
  steps: AgentStep[];
  streaming: boolean;
}) {
  if (steps.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-zinc-700 p-8 text-center text-zinc-400">
        <p className="text-lg">No steps yet</p>
        <p className="mt-1 text-sm">
          Ask the agent something — its thinking, tool calls and answer will appear here live.
        </p>
      </div>
    );
  }
  return (
    <ol className="space-y-3">
      {steps.map((step, i) => (
        <li
          key={step.id}
          className={`rounded-xl border p-4 ${KIND_STYLE[step.kind]}`}
        >
          <div className="flex items-baseline justify-between gap-3">
            <span className="font-medium">
              {KIND_ICON[step.kind]} {i + 1}. {step.label}
            </span>
            <span className="shrink-0 text-xs opacity-70">
              {formatLatency(step.latencyMs)}
              {step.usage ? ` · ${formatTokens(step.usage.totalTokens)} tok` : ""}
            </span>
          </div>
          {step.toolName && step.args && (
            <pre className="mt-2 overflow-x-auto rounded-lg bg-black/40 p-2 text-xs">
              {step.toolName}({JSON.stringify(step.args)})
            </pre>
          )}
          {(step.result ?? step.detail) && (
            <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed opacity-90">
              {step.result ?? step.detail}
            </p>
          )}
        </li>
      ))}
      {streaming && (
        <li className="animate-pulse rounded-xl border border-zinc-700 p-4 text-sm text-zinc-400">
          ● Streaming…
        </li>
      )}
    </ol>
  );
}

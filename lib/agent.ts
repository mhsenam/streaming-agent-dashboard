export type StepKind = "thinking" | "tool-call" | "tool-result" | "answer";

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface AgentStep {
  id: string;
  kind: StepKind;
  label: string;
  detail?: string;
  toolName?: string;
  args?: Record<string, unknown>;
  result?: string;
  latencyMs?: number;
  usage?: TokenUsage;
}

export type AgentEvent =
  | { type: "run-start"; runId: string; prompt: string; mode: "live" | "mock"; startedAt: number }
  | { type: "step"; step: AgentStep }
  | { type: "usage"; usage: TokenUsage }
  | { type: "done"; runId: string; answer: string; usage: TokenUsage; durationMs: number }
  | { type: "error"; runId: string; message: string };

export interface RunSummary {
  id: string;
  prompt: string;
  mode: "live" | "mock";
  status: "running" | "done" | "error" | "interrupted";
  startedAt: number;
  durationMs?: number;
  totalTokens: number;
  stepCount: number;
  answer?: string;
  error?: string;
}

export const TOKEN_BUDGET = 4000;

export function emptyUsage(): TokenUsage {
  return { inputTokens: 0, outputTokens: 0, totalTokens: 0 };
}

export function addUsage(a: TokenUsage, b: TokenUsage): TokenUsage {
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    totalTokens: a.totalTokens + b.totalTokens,
  };
}

/** Sum per-step usage across a timeline (steps without usage count as 0). */
export function aggregateUsage(steps: AgentStep[]): TokenUsage {
  return steps.reduce<TokenUsage>(
    (acc, s) => (s.usage ? addUsage(acc, s.usage) : acc),
    emptyUsage(),
  );
}

/** Pure reducer: apply one streamed event to the current step list. */
export function reduceSteps(steps: AgentStep[], event: AgentEvent): AgentStep[] {
  if (event.type !== "step") return steps;
  const step = event.step;
  const idx = steps.findIndex((s) => s.id === step.id);
  if (idx >= 0) {
    const next = [...steps];
    next[idx] = { ...next[idx], ...step };
    return next;
  }
  return [...steps, step];
}

export function formatTokens(n: number): string {
  return n.toLocaleString("en-US");
}

export function formatLatency(ms?: number): string {
  if (ms === undefined) return "—";
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(2)} s`;
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import RunHistory from "@/components/RunHistory";
import Timeline from "@/components/Timeline";
import TokenMeter from "@/components/TokenMeter";
import type { AgentEvent, AgentStep, RunSummary, TokenUsage } from "@/lib/agent";
import { aggregateUsage, emptyUsage, reduceSteps } from "@/lib/agent";
import { SseParser } from "@/lib/sse";

type Status = "idle" | "connecting" | "streaming" | "done" | "error" | "interrupted";

const EXAMPLES = [
  "What is 128 * 46?",
  "Search for how Server-Sent Events work",
  "Search for Vercel AI SDK streamText and tools",
];

const HISTORY_KEY = "streaming-agent-dashboard:runs";

function loadHistory(): RunSummary[] {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]") as RunSummary[];
  } catch {
    return [];
  }
}

export default function Dashboard() {
  const [prompt, setPrompt] = useState(EXAMPLES[0]);
  const [steps, setSteps] = useState<AgentStep[]>([]);
  const [usage, setUsage] = useState<TokenUsage>(emptyUsage());
  const [status, setStatus] = useState<Status>("idle");
  const [mode, setMode] = useState<"live" | "mock">("mock");
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [activeRun, setActiveRun] = useState<RunSummary | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const runStartRef = useRef(0);

  useEffect(() => {
    setRuns(loadHistory());
    fetch("/api/agent")
      .then((r) => r.json())
      .then((d) => setMode(d.mode === "live" ? "live" : "mock"))
      .catch(() => undefined);
  }, []);

  const saveRun = useCallback((run: RunSummary) => {
    setRuns((prev) => {
      const next = [run, ...prev.filter((r) => r.id !== run.id)].slice(0, 20);
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      } catch {
        /* storage full/blocked — history is best-effort */
      }
      return next;
    });
  }, []);

  const runAgent = useCallback(
    async (text: string) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setSteps([]);
      setUsage(emptyUsage());
      setAnswer("");
      setError("");
      setStatus("connecting");
      runStartRef.current = Date.now();
      const runId = `run_${Date.now().toString(36)}`;
      const summary: RunSummary = {
        id: runId,
        prompt: text,
        mode,
        status: "running",
        startedAt: runStartRef.current,
        totalTokens: 0,
        stepCount: 0,
      };
      setActiveRun(summary);

      try {
        const res = await fetch("/api/agent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: text }),
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          throw new Error(`Server returned ${res.status}`);
        }
        setStatus("streaming");
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        const parser = new SseParser();
        let sawDone = false;
        let localSteps: AgentStep[] = [];
        let localUsage = emptyUsage();

        const apply = (event: AgentEvent) => {
          if (event.type === "step") {
            localSteps = reduceSteps(localSteps, event);
            setSteps(localSteps);
            localUsage = aggregateUsage(localSteps);
            setUsage(localUsage);
          } else if (event.type === "usage") {
            localUsage = event.usage;
            setUsage(event.usage);
          } else if (event.type === "done") {
            sawDone = true;
            setAnswer(event.answer);
            setUsage(event.usage);
            setStatus("done");
            saveRun({
              ...summary,
              status: "done",
              durationMs: event.durationMs,
              totalTokens: event.usage.totalTokens,
              stepCount: localSteps.length,
              answer: event.answer,
            });
          } else if (event.type === "error") {
            throw new Error(event.message);
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          for (const event of parser.feed(decoder.decode(value, { stream: true }))) apply(event);
        }
        for (const event of parser.flush()) apply(event);
        if (!sawDone) {
          setStatus("interrupted");
          setError("Stream ended before the run finished.");
          saveRun({
            ...summary,
            status: "interrupted",
            durationMs: Date.now() - runStartRef.current,
            totalTokens: localUsage.totalTokens,
            stepCount: localSteps.length,
            error: "Stream interrupted",
          });
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        const message = err instanceof Error ? err.message : "Run failed";
        setError(message);
        setStatus("error");
        saveRun({
          ...summary,
          status: "error",
          durationMs: Date.now() - runStartRef.current,
          totalTokens: aggregateUsage(steps).totalTokens,
          stepCount: steps.length,
          error: message,
        });
      }
    },
    [mode, saveRun, steps],
  );

  const stop = () => abortRef.current?.abort();

  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <header>
        <h1 className="text-3xl font-bold">Streaming Agent Dashboard</h1>
        <p className="mt-1 text-zinc-400">
          Watch an agent think in real time: streamed steps, tool calls, and token usage over SSE.
        </p>
        <p className="mt-2 inline-block rounded-full border border-zinc-700 px-3 py-1 text-xs text-zinc-300">
          {mode === "mock" ? "🧪 Demo (mock) mode — no API key needed" : "⚡ Live mode — OpenAI via Vercel AI SDK"}
        </p>
      </header>

      <form
        className="mt-6 flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (prompt.trim()) void runAgent(prompt.trim());
        }}
      >
        <input
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Ask the agent… e.g. What is 128 * 46?"
          className="flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-3 outline-none focus:border-sky-500"
          aria-label="Agent prompt"
        />
        <button
          type="submit"
          disabled={status === "streaming" || status === "connecting"}
          className="rounded-lg bg-sky-600 px-6 py-3 font-semibold hover:bg-sky-500 disabled:opacity-50"
        >
          {status === "streaming" || status === "connecting" ? "Running…" : "Run agent"}
        </button>
        {(status === "streaming" || status === "connecting") && (
          <button
            type="button"
            onClick={stop}
            className="rounded-lg border border-zinc-700 px-6 py-3 hover:bg-zinc-800"
          >
            Stop
          </button>
        )}
      </form>

      <div className="mt-3 flex flex-wrap gap-2">
        {EXAMPLES.map((ex) => (
          <button
            key={ex}
            onClick={() => {
              setPrompt(ex);
              void runAgent(ex);
            }}
            className="rounded-full border border-zinc-700 px-3 py-1 text-xs text-zinc-300 hover:border-zinc-500"
          >
            {ex}
          </button>
        ))}
      </div>

      {status === "connecting" && (
        <p className="mt-4 animate-pulse text-sm text-zinc-400">Connecting to the agent stream…</p>
      )}
      {(status === "error" || status === "interrupted") && (
        <div className="mt-4 rounded-xl border border-red-500/50 bg-red-500/10 p-4">
          <p className="font-medium text-red-300">
            {status === "interrupted" ? "Stream interrupted" : "Run failed"}: {error}
          </p>
          <button
            onClick={() => void runAgent(prompt)}
            className="mt-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold hover:bg-red-500"
          >
            Retry
          </button>
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px]">
        <section>
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="font-semibold">Live timeline</h2>
            <span className="text-xs text-zinc-400">
              {status === "streaming"
                ? "● streaming"
                : status === "done"
                  ? `✓ done in ${activeRun?.durationMs ? (activeRun.durationMs / 1000).toFixed(1) : "?"}s`
                  : status}
            </span>
          </div>
          <Timeline steps={steps} streaming={status === "streaming"} />
          {answer && (
            <div className="mt-4 rounded-xl border border-sky-400/40 bg-sky-400/10 p-4">
              <h3 className="font-semibold text-sky-200">Final answer</h3>
              <p className="mt-1 text-sm leading-relaxed">{answer}</p>
            </div>
          )}
        </section>
        <aside className="space-y-4">
          <TokenMeter usage={usage} />
          <RunHistory
            runs={runs}
            onSelect={(run) => {
              setPrompt(run.prompt);
              setAnswer(run.answer ?? "");
              setError(run.error ?? "");
              setStatus(run.status === "done" ? "done" : "idle");
              setSteps([]);
            }}
            onClear={() => {
              setRuns([]);
              localStorage.removeItem(HISTORY_KEY);
            }}
          />
        </aside>
      </div>

      <footer className="mt-10 border-t border-zinc-800 pt-4 text-xs text-zinc-500">
        Built by Mohsen Amini · Next.js + React 19 + SSE + Vercel AI SDK ·{" "}
        {mode === "mock"
          ? "Demo mode: scripted mock agent, no key required. Set OPENAI_API_KEY for live runs."
          : "Live mode: real OpenAI model with calculator + webSearch tools."}
      </footer>
    </main>
  );
}

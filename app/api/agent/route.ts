import { openai } from "@ai-sdk/openai";
import { stepCountIs, streamText, tool } from "ai";
import { z } from "zod";
import type { AgentEvent, AgentStep, TokenUsage } from "@/lib/agent";
import { emptyUsage } from "@/lib/agent";
import { mockAgentRun } from "@/lib/mock-agent";
import { encodeSseEvent } from "@/lib/sse";
import { calculator, searchDocs } from "@/lib/tools";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function resolveMode(search: URLSearchParams): "live" | "mock" {
  if (search.get("demo") === "1") return "mock";
  if (process.env.AGENT_MODE === "mock") return "mock";
  if (process.env.AGENT_MODE === "openai" && process.env.OPENAI_API_KEY) return "live";
  return process.env.OPENAI_API_KEY ? "live" : "mock";
}

export async function GET(req: Request) {
  const mode = resolveMode(new URL(req.url).searchParams);
  return Response.json({ mode, live: mode === "live" });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { prompt?: string };
  const prompt = (body.prompt ?? "").trim();
  if (!prompt) {
    return Response.json({ error: "prompt is required" }, { status: 400 });
  }
  const runId = `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const mode = resolveMode(new URL(req.url).searchParams);

  const stream = new ReadableStream<string>({
    async start(controller) {
      const send = (event: AgentEvent) => controller.enqueue(encodeSseEvent(event));
      try {
        if (mode === "mock") {
          for await (const event of mockAgentRun(prompt, runId)) send(event);
        } else {
          await runLiveAgent(prompt, runId, send);
        }
      } catch (err) {
        send({
          type: "error",
          runId,
          message: err instanceof Error ? err.message : "Agent run failed",
        });
      } finally {
        controller.enqueue("data: [DONE]\n\n");
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}

async function runLiveAgent(
  prompt: string,
  runId: string,
  send: (e: AgentEvent) => void,
) {
  const startedAt = Date.now();
  send({ type: "run-start", runId, prompt, mode: "live", startedAt });
  let stepIndex = 0;
  let currentStep: AgentStep | null = null;
  let total = emptyUsage();

  const tools = {
    calculator: tool({
      description: "Evaluate a simple arithmetic expression.",
      inputSchema: z.object({ expression: z.string() }),
      execute: async ({ expression }: { expression: string }) => calculator(expression),
    }),
    webSearch: tool({
      description: "Search the local demo documentation corpus.",
      inputSchema: z.object({ query: z.string() }),
      execute: async ({ query }: { query: string }) =>
        searchDocs(query).map((d) => `${d.title}: ${d.snippet}`),
    }),
  };

  const result = streamText({
    model: openai(process.env.OPENAI_MODEL ?? "gpt-4o-mini"),
    system:
      "You are a helpful agent. Use the calculator for arithmetic and webSearch for factual questions. Keep answers concise.",
    prompt,
    tools,
    stopWhen: stepCountIs(5),
  });

  let answer = "";
  for await (const part of result.fullStream) {
    const p = part as unknown as Record<string, unknown>;
    if (p.type === "text-delta") {
      answer += String(p.text ?? "");
    } else if (p.type === "tool-call") {
      stepIndex += 1;
      currentStep = {
        id: `s${stepIndex}`,
        kind: "tool-call",
        label: `Calling tool: ${String(p.toolName)}`,
        toolName: String(p.toolName),
        args: (p.input ?? p.args ?? {}) as Record<string, unknown>,
      };
      send({ type: "step", step: currentStep });
    } else if (p.type === "tool-result") {
      stepIndex += 1;
      send({
        type: "step",
        step: {
          id: `s${stepIndex}`,
          kind: "tool-result",
          label: `Tool result: ${String(p.toolName)}`,
          toolName: String(p.toolName),
          result: typeof p.output === "string" ? p.output : JSON.stringify(p.output),
        },
      });
    } else if (p.type === "finish") {
      const u = (p.usage ?? {}) as Partial<TokenUsage> & { totalTokens?: number };
      const usage: TokenUsage = {
        inputTokens: u.inputTokens ?? 0,
        outputTokens: u.outputTokens ?? 0,
        totalTokens:
          u.totalTokens ?? (u.inputTokens ?? 0) + (u.outputTokens ?? 0),
      };
      total = {
        inputTokens: total.inputTokens + usage.inputTokens,
        outputTokens: total.outputTokens + usage.outputTokens,
        totalTokens: total.totalTokens + usage.totalTokens,
      };
      send({ type: "usage", usage: total });
    }
  }

  const usage = await result.usage;
  if (usage) {
    total = {
      inputTokens: usage.inputTokens ?? total.inputTokens,
      outputTokens: usage.outputTokens ?? total.outputTokens,
      totalTokens: usage.totalTokens ?? total.totalTokens,
    };
  }
  const text = answer.trim() || (await result.text).trim() || "Done.";
  stepIndex += 1;
  send({
    type: "step",
    step: { id: `s${stepIndex}`, kind: "answer", label: "Final answer", detail: text },
  });
  send({ type: "done", runId, answer: text, usage: total, durationMs: Date.now() - startedAt });
}

import type { AgentEvent, AgentStep, TokenUsage } from "./agent";
import { calculator, searchDocs } from "./tools";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function usage(input: number, output: number): TokenUsage {
  return { inputTokens: input, outputTokens: output, totalTokens: input + output };
}

/**
 * Scripted mock agent: streams realistic steps/tool calls/tokens with no
 * LLM key. Picks a tool based on the prompt so the demo feels responsive:
 * arithmetic -> calculator, otherwise -> mock web search over local docs.
 */
export async function* mockAgentRun(
  prompt: string,
  runId: string,
): AsyncGenerator<AgentEvent> {
  const startedAt = Date.now();
  const isMath = /[0-9]+\s*[+\-*/]\s*[0-9]+/.test(prompt) || /calculat|plus|minus|times|divide|percent/i.test(prompt);
  const t0 = Date.now();

  yield { type: "run-start", runId, prompt, mode: "mock", startedAt };

  const step = (id: string, partial: Omit<AgentStep, "id">): AgentStep => ({ id, ...partial });

  yield {
    type: "step",
    step: step("s1", {
      kind: "thinking",
      label: "Planning how to answer",
      detail: `Breaking down the request: "${prompt.slice(0, 80)}${prompt.length > 80 ? "…" : ""}"`,
      latencyMs: 210,
      usage: usage(48, 32),
    }),
  };
  await sleep(350);

  if (isMath) {
    const expr = prompt.match(/([0-9][0-9+\-*/().\s%]*)/)?.[1]?.trim() ?? "128 * 46";
    let result = "—";
    try {
      result = calculator(expr);
    } catch {
      result = "could not evaluate that expression";
    }
    yield {
      type: "step",
      step: step("s2", {
        kind: "tool-call",
        label: "Calling tool: calculator",
        toolName: "calculator",
        args: { expression: expr },
        latencyMs: 96,
        usage: usage(12, 18),
      }),
    };
    await sleep(450);
    yield {
      type: "step",
      step: step("s3", {
        kind: "tool-result",
        label: "Tool result: calculator",
        toolName: "calculator",
        result: `${expr} = ${result}`,
        latencyMs: 41,
        usage: usage(6, 9),
      }),
    };
    await sleep(350);
    const answer = `The calculation is ${expr} = ${result}.`;
    yield {
      type: "step",
      step: step("s4", {
        kind: "answer",
        label: "Final answer",
        detail: answer,
        latencyMs: 180,
        usage: usage(20, 26),
      }),
    };
    await sleep(250);
    const total = usage(86, 85);
    yield { type: "usage", usage: total };
    yield { type: "done", runId, answer, usage: total, durationMs: Date.now() - t0 };
    return;
  }

  const query = prompt.replace(/^(search|find|look up|what is|tell me about)\s+/i, "").trim() || prompt;
  yield {
    type: "step",
    step: step("s2", {
      kind: "tool-call",
      label: "Calling tool: webSearch",
      toolName: "webSearch",
      args: { query },
      latencyMs: 132,
      usage: usage(14, 22),
    }),
  };
  await sleep(500);
  const docs = searchDocs(query);
  yield {
    type: "step",
    step: step("s3", {
      kind: "tool-result",
      label: `Tool result: webSearch (${docs.length} hits)`,
      toolName: "webSearch",
      result: docs.map((d) => `• ${d.title} — ${d.snippet.slice(0, 110)}…`).join("\n"),
      latencyMs: 58,
      usage: usage(38, 11),
    }),
  };
  await sleep(400);
  const answer = docs.length
    ? `Based on the search results, the most relevant source is "${docs[0].title}": ${docs[0].snippet}`
    : "I couldn't find a relevant source in the demo corpus.";
  yield {
    type: "step",
    step: step("s4", {
      kind: "answer",
      label: "Final answer",
      detail: answer,
      latencyMs: 240,
      usage: usage(64, 58),
    }),
  };
  await sleep(250);
  const total = usage(164, 123);
  yield { type: "usage", usage: total };
  yield { type: "done", runId, answer, usage: total, durationMs: Date.now() - t0 };
}

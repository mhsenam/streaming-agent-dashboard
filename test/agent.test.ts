import { describe, expect, it } from "vitest";
import {
  addUsage,
  aggregateUsage,
  emptyUsage,
  reduceSteps,
  type AgentEvent,
  type AgentStep,
} from "../lib/agent";
import { SseParser } from "../lib/sse";
import { calculator, searchDocs } from "../lib/tools";
import { mockAgentRun } from "../lib/mock-agent";

describe("SSE parser", () => {
  it("parses a complete event from one chunk", () => {
    const p = new SseParser();
    const events = p.feed('data: {"type":"usage","usage":{"inputTokens":1,"outputTokens":2,"totalTokens":3}}\n\n');
    expect(events).toHaveLength(1);
    expect(events[0].type).toBe("usage");
  });

  it("reassembles an event split across chunks", () => {
    const p = new SseParser();
    const a = p.feed('data: {"type":"step","step":{"id":"s1","kind":"thin');
    const b = p.feed('king","label":"hi"}}\n\n');
    expect(a).toHaveLength(0);
    expect(b).toHaveLength(1);
    expect((b[0] as { step: { label: string } }).step.label).toBe("hi");
  });

  it("skips heartbeats and [DONE]", () => {
    const p = new SseParser();
    const events = p.feed(": ping\n\ndata: [DONE]\n\n");
    expect(events).toHaveLength(0);
  });

  it("ignores a malformed line instead of throwing", () => {
    const p = new SseParser();
    expect(() => p.feed("data: not-json\n\n")).not.toThrow();
    expect(p.feed('data: {"type":"usage","usage":{"inputTokens":0,"outputTokens":0,"totalTokens":0}}\n\n')).toHaveLength(1);
  });
});

describe("token aggregation", () => {
  it("sums per-step usage and ignores steps without usage", () => {
    const steps: AgentStep[] = [
      { id: "s1", kind: "thinking", label: "a", usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 } },
      { id: "s2", kind: "tool-call", label: "b" },
      { id: "s3", kind: "answer", label: "c", usage: { inputTokens: 4, outputTokens: 6, totalTokens: 10 } },
    ];
    expect(aggregateUsage(steps)).toEqual({ inputTokens: 14, outputTokens: 11, totalTokens: 25 });
  });

  it("addUsage is associative with the empty usage", () => {
    const u = { inputTokens: 3, outputTokens: 7, totalTokens: 10 };
    expect(addUsage(emptyUsage(), u)).toEqual(u);
  });
});

describe("step reducer", () => {
  it("appends new steps and merges updates to an existing step id", () => {
    const step: AgentStep = { id: "s1", kind: "thinking", label: "Thinking" };
    const ev: AgentEvent = { type: "step", step };
    let steps = reduceSteps([], ev);
    expect(steps).toHaveLength(1);
    steps = reduceSteps(steps, {
      type: "step",
      step: { ...step, label: "Thinking (done)", latencyMs: 120 },
    });
    expect(steps).toHaveLength(1);
    expect(steps[0].label).toBe("Thinking (done)");
    expect(steps[0].latencyMs).toBe(120);
  });

  it("ignores non-step events", () => {
    const steps: AgentStep[] = [{ id: "s1", kind: "thinking", label: "a" }];
    expect(reduceSteps(steps, { type: "usage", usage: emptyUsage() })).toEqual(steps);
  });
});

describe("calculator tool", () => {
  it("respects operator precedence and parentheses", () => {
    expect(calculator("2 + 3 * 4")).toBe("14");
    expect(calculator("(2 + 3) * 4")).toBe("20");
    expect(calculator("128 * 46")).toBe("5888");
  });

  it("rejects non-arithmetic input (no eval)", () => {
    expect(() => calculator("process.exit()")).toThrow();
    expect(() => calculator("1 + foo")).toThrow();
  });
});

describe("mock web search", () => {
  it("returns relevant local docs for a query", () => {
    const hits = searchDocs("Server-Sent Events");
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].title.toLowerCase()).toContain("server-sent");
  });
});

describe("mock agent routing", () => {
  it("routes an arithmetic prompt to the calculator and returns 5888", async () => {
    const events: AgentEvent[] = [];
    for await (const e of mockAgentRun("What is 128 * 46?", "run_test")) events.push(e);
    const toolCall = events.find(
      (e) => e.type === "step" && e.step.kind === "tool-call",
    ) as Extract<AgentEvent, { type: "step" }> | undefined;
    expect(toolCall?.step.toolName).toBe("calculator");
    const done = events.find((e) => e.type === "done") as Extract<AgentEvent, { type: "done" }> | undefined;
    expect(done?.answer).toContain("5888");
    expect(events[events.length - 1].type).toBe("done");
  });

  it("routes a question prompt to webSearch", async () => {
    const events: AgentEvent[] = [];
    for await (const e of mockAgentRun("Search for how SSE works", "run_test2")) events.push(e);
    const toolCall = events.find(
      (e) => e.type === "step" && e.step.kind === "tool-call",
    ) as Extract<AgentEvent, { type: "step" }> | undefined;
    expect(toolCall?.step.toolName).toBe("webSearch");
  });
});

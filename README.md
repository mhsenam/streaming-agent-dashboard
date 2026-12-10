Watch an agent think in real time: streamed steps, tool calls, and token usage over SSE.

# Streaming Agent Dashboard

A Next.js dashboard that shows an AI agent working — live. Type a prompt, hit **Run agent**, and watch the timeline fill with thinking steps, tool calls, tool results, per-step latency, and token usage as they stream in over Server-Sent Events (SSE). Past runs are kept in a local run history.

Built by Mohsen Amini · Next.js (App Router) · React 19 · SSE · Vercel AI SDK · Tailwind CSS.

## Demo mode (no API key needed)

This repo runs **fully without an LLM API key**. With no `OPENAI_API_KEY` set, the server streams a scripted mock agent (`lib/mock-agent.ts`) that produces realistic steps, real tool calls (calculator + mock web search over local demo data), per-step token counts, and a final answer — with the same SSE event shape as live mode, so the dashboard behaves identically.

- Arithmetic prompt (`What is 128 * 46?`) → mock agent calls the **calculator** tool.
- Anything else → mock agent calls **webSearch** over the local demo corpus in `lib/tools.ts`.

## How it works / architecture

```
Browser (React dashboard) ──POST /api/agent {prompt}──▶ Next.js route handler
        ▲                                                        │
        │  text/event-stream (SSE, one JSON event per line)      │
        │                                                        ▼
        │                                   ┌─ mock mode: lib/mock-agent.ts
        │                                   │  scripted steps + real tools
        │                                   └─ live mode: Vercel AI SDK
        │                                      streamText + tools
        │                                      (calculator, webSearch)
        └─ SseParser (lib/sse.ts) reassembles chunked events,
           reduceSteps (lib/agent.ts) appends/merges steps,
           aggregateUsage sums per-step tokens
```

SSE event envelope (one JSON object per `data:` line):

| Event | Payload |
| --- | --- |
| `run-start` | `runId`, `prompt`, `mode` (`live`/`mock`), `startedAt` |
| `step` | `AgentStep`: `kind` (`thinking`/`tool-call`/`tool-result`/`answer`), `label`, `toolName`, `args`, `result`, `latencyMs`, `usage` |
| `usage` | running `TokenUsage` totals |
| `done` | `answer`, final `usage`, `durationMs` |
| `error` | `message` |

Key files:

| File | What it does |
| --- | --- |
| `app/page.tsx` | Dashboard: prompt form, run state machine (idle → connecting → streaming → done / error / interrupted), retry, history |
| `app/api/agent/route.ts` | SSE route handler; picks mock vs live, streams events |
| `lib/agent.ts` | Types, `reduceSteps`, `aggregateUsage`, token budget |
| `lib/sse.ts` | Incremental SSE parser (handles events split across chunks) |
| `lib/mock-agent.ts` | Scripted mock agent for demo mode |
| `lib/tools.ts` | Real tools: safe calculator (no `eval`) + mock web search over local docs |
| `components/Timeline.tsx` | Live step timeline with latency + per-step tokens |
| `components/TokenMeter.tsx` | Token-usage meter/counter vs a 4,000-token budget |
| `components/RunHistory.tsx` | Run history (localStorage, up to 20 runs) |
| `test/agent.test.ts` | Vitest tests for SSE parsing, token aggregation, step reducer, tools |

## Setup

```bash
git clone <repo-url> streaming-agent-dashboard
cd streaming-agent-dashboard
npm install
cp .env.example .env.local   # optional; leave OPENAI_API_KEY empty for demo mode
```

### Env vars

| Variable | Required | Description |
| --- | --- | --- |
| `OPENAI_API_KEY` | No | OpenAI key for **live** mode. Empty → demo (mock) mode. Never commit a real key. |
| `AGENT_MODE` | No | `openai` (default when a key is set) or `mock`. |
| `OPENAI_MODEL` | No | Model for live mode (default `gpt-4o-mini`). |

## How to run it

```bash
npm run dev        # http://localhost:3000 — demo mode works with no key
npm run build      # production build
npm start          # serve the production build
npm test           # vitest
npm run typecheck  # tsc --noEmit
```

Try these prompts in demo mode:

- `What is 128 * 46?` — calculator tool call
- `Search for how Server-Sent Events work` — web search tool call
- `Search for Vercel AI SDK streamText and tools` — web search tool call

For live mode, set `OPENAI_API_KEY` in `.env.local` and restart — the badge in the header switches from "Demo (mock) mode" to "Live mode", and the same tools run against the real model via the Vercel AI SDK.

## States handled

- **Empty:** no steps yet / no runs yet placeholders.
- **Loading:** "Connecting…" then a pulsing "Streaming…" row while events arrive.
- **Interrupted:** if the stream ends before `done`, the dashboard shows "Stream interrupted" with a **Retry** button.
- **Error:** server/tool failures surface with the message and a Retry button.
- **Stop:** cancel a running stream from the UI.

## Demo note

The demo is the point: the mock agent is scripted but the streaming is real — the server genuinely sends SSE events over time, the client genuinely parses and renders them as they arrive, and the tools it "calls" (calculator, local search) really execute. Swap in a key and the same UI shows a real model thinking. A good demo recording: run `What is 128 * 46?` then a search prompt, and show the token meter climbing and the history filling up.

## CI

GitHub Actions (`.github/workflows/ci.yml`) runs on push/PR: `npm ci` → typecheck → build → test.

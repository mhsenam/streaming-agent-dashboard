# streaming-agent-dashboard

I wanted to actually *see* an agent think — not just get an answer back, but watch the steps, the tool calls, the tokens ticking up. So this is a dashboard that streams an agent's work live over SSE. Type a prompt, hit **Run agent**, and the timeline fills in as it goes: thinking steps, tool calls, tool results, per-step latency, token usage.

![How it works](docs/architecture.svg)

## Demo mode (no API key needed)

This runs fully without an LLM key. With no `OPENAI_API_KEY` set, the server streams a scripted mock agent that produces realistic steps and makes *real* tool calls — a calculator (no `eval`, it's a safe parser) and a mock web search over local demo data — with the same SSE event shape as live mode, so the dashboard behaves identically.

Try these:

- `What is 128 * 46?` — the mock agent calls the **calculator** tool.
- `Search for how Server-Sent Events work` — it calls **webSearch** instead.

## What's on screen

- **Timeline** — every step as it streams in, with latency and per-step tokens.
- **Token meter** — running usage against a 4,000-token budget.
- **Run history** — past runs kept in localStorage (up to 20).
- **States that actually work** — connecting, streaming, interrupted streams with a Retry button, errors with a Retry button, and a Stop button while a run is going.

## Run it

```bash
npm install
cp .env.example .env.local   # optional — leave the key empty for demo mode
npm run dev                  # http://localhost:3000
npm test                     # 13/13 passing
npm run typecheck
```

For live mode, set `OPENAI_API_KEY` in `.env.local` and restart — the badge in the header switches from "Demo (mock) mode" to "Live mode", and the same tools run against the real model through the Vercel AI SDK. `OPENAI_MODEL` defaults to `gpt-4o-mini`.

## How the stream works

One JSON object per `data:` line: `run-start`, then `step` events (`thinking` / `tool-call` / `tool-result` / `answer`), running `usage` totals, and finally `done` (or `error`). The client parser in `lib/sse.ts` reassembles events even when they arrive split across chunks, and `lib/agent.ts` merges steps and sums up the tokens.

## Honest note

The demo is the point, but the demo *is* scripted — the mock agent follows a script, it doesn't actually reason. What's real: the streaming is real, the parsing is real, and the tools it "calls" really execute. Swap in a key and the same UI shows a real model thinking.

MIT — see [LICENSE](LICENSE).

/**
 * The agent's real tools. Both are deterministic and safe to run without
 * any external service, so they work identically in live and mock mode.
 */

/** Calculator: evaluates simple arithmetic only — no `eval`, no code exec. */
export function calculator(expression: string): string {
  const cleaned = expression.replace(/\s+/g, "");
  if (!/^[0-9+\-*/().%]+$/.test(cleaned) || cleaned.length === 0) {
    throw new Error(`Unsupported expression: ${expression}`);
  }
  // Tokenise numbers and operators, then evaluate with two-pass precedence.
  const tokens = cleaned.match(/(\d+(?:\.\d+)?|[+\-*/()%])/g) ?? [];
  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];
  function parsePrimary(): number {
    const tok = next();
    if (tok === "(") {
      const v = parseAddSub();
      if (next() !== ")") throw new Error("Mismatched parentheses");
      return v;
    }
    if (tok === "-") return -parsePrimary();
    const n = Number(tok);
    if (Number.isNaN(n)) throw new Error(`Unexpected token: ${tok}`);
    return n;
  }
  function parseMulDiv(): number {
    let v = parsePrimary();
    while (peek() === "*" || peek() === "/" || peek() === "%") {
      const op = next();
      const rhs = parsePrimary();
      v = op === "*" ? v * rhs : op === "/" ? v / rhs : v % rhs;
    }
    return v;
  }
  function parseAddSub(): number {
    let v = parseMulDiv();
    while (peek() === "+" || peek() === "-") {
      const op = next();
      const rhs = parseMulDiv();
      v = op === "+" ? v + rhs : v - rhs;
    }
    return v;
  }
  const result = parseAddSub();
  if (pos !== tokens.length) throw new Error(`Unexpected token: ${tokens[pos]}`);
  if (!Number.isFinite(result)) throw new Error("Result is not finite");
  return String(result);
}

export interface DemoDoc {
  id: string;
  title: string;
  snippet: string;
  url: string;
}

/** Local demo corpus for the mock web-search tool (no network needed). */
export const DEMO_DOCS: DemoDoc[] = [
  {
    id: "sse-101",
    title: "Server-Sent Events, explained",
    snippet:
      "SSE is a one-way stream from server to browser over plain HTTP. The server sends `data:` lines; the browser's EventSource (or fetch reader) consumes them as they arrive.",
    url: "https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events",
  },
  {
    id: "next-sse",
    title: "Streaming responses in Next.js App Router",
    snippet:
      "Route handlers can return a ReadableStream with `text/event-stream` content type. Next.js does not buffer the response, so each chunk reaches the client as soon as it is enqueued.",
    url: "https://nextjs.org/docs/app/getting-started/server-and-client-components",
  },
  {
    id: "vercel-ai-sdk",
    title: "Vercel AI SDK: streamText and tools",
    snippet:
      "streamText streams model output token by token and can call tools mid-generation. Each tool call and result arrives as a stream part, which maps naturally onto an agent timeline.",
    url: "https://ai-sdk.dev/docs/ai-sdk-core/generating-text",
  },
  {
    id: "token-pricing",
    title: "Why token usage matters",
    snippet:
      "Every agent step costs input + output tokens. Tracking usage per step — not just per run — shows which tools and reasoning steps are expensive.",
    url: "https://platform.openai.com/docs/pricing",
  },
];

/** Mock web search over the local demo corpus. */
export function searchDocs(query: string): DemoDoc[] {
  const q = query.toLowerCase().trim();
  if (!q) return DEMO_DOCS.slice(0, 2);
  const words = q.split(/\s+/);
  const scored = DEMO_DOCS.map((doc) => ({
    doc,
    score: words.filter(
      (w) => doc.title.toLowerCase().includes(w) || doc.snippet.toLowerCase().includes(w),
    ).length,
  }));
  const hits = scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score);
  return (hits.length > 0 ? hits : scored.slice(0, 1)).map((s) => s.doc).slice(0, 3);
}

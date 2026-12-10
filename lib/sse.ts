import type { AgentEvent } from "./agent";

/**
 * Incremental SSE parser: feed it raw text chunks as they arrive from
 * `fetch(...).body.getReader()` and it yields complete parsed events.
 * Handles events split across chunk boundaries and multi-line `data:`.
 */
export class SseParser {
  private buffer = "";

  feed(chunk: string): AgentEvent[] {
    this.buffer += chunk;
    const events: AgentEvent[] = [];
    let idx: number;
    while ((idx = this.buffer.indexOf("\n\n")) !== -1) {
      const raw = this.buffer.slice(0, idx);
      this.buffer = this.buffer.slice(idx + 2);
      const dataLines = raw
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart());
      if (dataLines.length === 0) continue; // comment / heartbeat
      const text = dataLines.join("\n");
      if (text === "[DONE]") continue;
      try {
        events.push(JSON.parse(text) as AgentEvent);
      } catch {
        // Ignore a malformed line rather than killing the whole stream.
      }
    }
    return events;
  }

  flush(): AgentEvent[] {
    if (!this.buffer.trim()) return [];
    const rest = this.buffer;
    this.buffer = "";
    try {
      return [JSON.parse(rest.replace(/^data:\s*/, "")) as AgentEvent];
    } catch {
      return [];
    }
  }
}

export function encodeSseEvent(event: unknown): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

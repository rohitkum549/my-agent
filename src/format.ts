import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";

export interface FormattedResult {
  lines: string[];
  failed: boolean;
}

export function formatSdkMessage(message: SDKMessage): FormattedResult {
  if (message.type === "assistant" && Array.isArray(message.message?.content)) {
    const lines: string[] = [];
    for (const block of message.message.content) {
      if ("text" in block && typeof block.text === "string") {
        const trimmed = block.text.trim();
        if (trimmed.length > 0) {
          lines.push(trimmed);
        }
      } else if ("name" in block && typeof block.name === "string") {
        lines.push(`Tool: ${block.name}`);
      }
    }
    return { lines, failed: false };
  }

  if (message.type === "result") {
    const cost = message.total_cost_usd.toFixed(4);
    const durationSec = (message.duration_ms / 1000).toFixed(2);
    const summary = `Done: ${message.subtype} (turns: ${message.num_turns}, cost: $${cost}, duration: ${durationSec}s)`;

    if (message.subtype === "success") {
      return { lines: [summary], failed: false };
    }

    const errorDetails =
      message.errors.length > 0 ? message.errors.map((err) => `Error: ${err}`) : [];
    return { lines: [summary, ...errorDetails], failed: true };
  }

  return { lines: [], failed: false };
}

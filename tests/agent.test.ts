import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import {
  DEFAULT_ALLOWED_TOOLS,
  DEFAULT_MAX_TURNS,
  DEFAULT_TARGET,
  buildAgentOptions,
  parseCliArgs,
  resolveAuthProvider,
} from "../src/config.js";
import { formatSdkMessage } from "../src/format.js";

describe("resolveAuthProvider", () => {
  it("returns null when no credentials are set", () => {
    assert.equal(resolveAuthProvider({}), null);
  });

  it("detects ANTHROPIC_API_KEY", () => {
    assert.equal(
      resolveAuthProvider({ ANTHROPIC_API_KEY: "sk-ant-test" }),
      "anthropic",
    );
  });

  it("ignores whitespace-only ANTHROPIC_API_KEY", () => {
    assert.equal(resolveAuthProvider({ ANTHROPIC_API_KEY: "   " }), null);
  });

  it("detects third-party providers", () => {
    assert.equal(resolveAuthProvider({ CLAUDE_CODE_USE_BEDROCK: "1" }), "bedrock");
    assert.equal(
      resolveAuthProvider({
        CLAUDE_CODE_USE_ANTHROPIC_AWS: "1",
        ANTHROPIC_AWS_WORKSPACE_ID: "ws-123",
      }),
      "anthropic-aws",
    );
    assert.equal(resolveAuthProvider({ CLAUDE_CODE_USE_VERTEX: "true" }), "vertex");
    assert.equal(resolveAuthProvider({ CLAUDE_CODE_USE_FOUNDRY: "1" }), "foundry");
  });
});

describe("parseCliArgs", () => {
  it("uses quickstart defaults when called with no flags", () => {
    const config = parseCliArgs([]);
    assert.equal(config.target, DEFAULT_TARGET);
    assert.match(config.prompt, /utils\.py/);
    assert.equal(config.permissionMode, "acceptEdits");
    assert.equal(config.allowBash, false);
    assert.equal(config.maxTurns, DEFAULT_MAX_TURNS);
    assert.equal(config.dryRun, false);
  });

  it("parses custom flags accurately", () => {
    const config = parseCliArgs([
      "--target",
      "src/app.py",
      "--mode",
      "plan",
      "--allow-bash",
      "--max-turns",
      "6",
      "--max-budget-usd",
      "0.5",
      "--model",
      "claude-sonnet-4-6",
      "--dry-run",
    ]);
    assert.equal(config.target, "src/app.py");
    assert.match(config.prompt, /src\/app\.py/);
    assert.equal(config.permissionMode, "plan");
    assert.equal(config.allowBash, true);
    assert.equal(config.maxTurns, 6);
    assert.equal(config.maxBudgetUsd, 0.5);
    assert.equal(config.model, "claude-sonnet-4-6");
    assert.equal(config.dryRun, true);
  });

  it("rejects unsupported flags and unsafe permission modes", () => {
    assert.throws(() => parseCliArgs(["--unknown"]), /Unknown flag/);
    assert.throws(
      () => parseCliArgs(["--mode", "bypassPermissions"]),
      /Invalid value for --mode/,
    );
    assert.throws(() => parseCliArgs(["--max-turns", "0"]), /positive number/);
  });
});

describe("buildAgentOptions", () => {
  it("enables Bash only when allowBash is true", () => {
    const base = buildAgentOptions(parseCliArgs([]), {}, "/repo");
    assert.deepEqual(base.allowedTools, [...DEFAULT_ALLOWED_TOOLS]);
    assert.equal(base.cwd, "/repo");

    const withBash = buildAgentOptions(
      parseCliArgs(["--allow-bash"]),
      { ANTHROPIC_MODEL: "claude-sonnet-4-6" },
      "/repo",
    );
    assert.deepEqual(withBash.allowedTools, [...DEFAULT_ALLOWED_TOOLS, "Bash"]);
    assert.equal(withBash.model, "claude-sonnet-4-6");
  });
});

describe("formatSdkMessage", () => {
  it("formats assistant text and tool_use blocks", () => {
    const message = {
      type: "assistant",
      message: {
        content: [
          { type: "text", text: "Inspecting utils.py for crash risks." },
          { type: "tool_use", name: "Read", id: "tool_1", input: {} },
        ],
      },
    } as unknown as SDKMessage;

    const result = formatSdkMessage(message);
    assert.equal(result.failed, false);
    assert.deepEqual(result.lines, [
      "Inspecting utils.py for crash risks.",
      "Tool: Read",
    ]);
  });

  it("formats success and error result messages", () => {
    const success = {
      type: "result",
      subtype: "success",
      duration_ms: 2340,
      num_turns: 4,
      total_cost_usd: 0.01234,
    } as unknown as SDKMessage;

    assert.deepEqual(formatSdkMessage(success), {
      lines: ["Done: success (turns: 4, cost: $0.0123, duration: 2.34s)"],
      failed: false,
    });

    const failure = {
      type: "result",
      subtype: "error_max_turns",
      duration_ms: 5000,
      num_turns: 12,
      total_cost_usd: 0.05,
      errors: ["Reached max turns"],
    } as unknown as SDKMessage;

    assert.deepEqual(formatSdkMessage(failure), {
      lines: [
        "Done: error_max_turns (turns: 12, cost: $0.0500, duration: 5.00s)",
        "Error: Reached max turns",
      ],
      failed: true,
    });
  });
});

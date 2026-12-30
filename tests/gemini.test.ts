import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  DEFAULT_GEMINI_MODEL,
  buildGeminiDeclarations,
  executeWorkspaceTool,
  resolveGeminiApiKey,
  resolveGeminiModel,
} from "../src/gemini-agent.js";
import {
  listWorkspaceFiles,
  readWorkspaceFile,
  resolveSafePath,
  writeWorkspaceFile,
} from "../src/tools.js";

describe("resolveGeminiApiKey & resolveGeminiModel", () => {
  it("resolves GEMINI_API_KEY and falls back to GOOGLE_API_KEY", () => {
    assert.equal(resolveGeminiApiKey({}), null);
    assert.equal(resolveGeminiApiKey({ GEMINI_API_KEY: "  " }), null);
    assert.equal(
      resolveGeminiApiKey({ GEMINI_API_KEY: "gem-test" }),
      "gem-test",
    );
    assert.equal(
      resolveGeminiApiKey({ GOOGLE_API_KEY: "goog-test" }),
      "goog-test",
    );
  });

  it("prefers CLI model, then GEMINI_MODEL, then default", () => {
    assert.equal(resolveGeminiModel(undefined, {}), DEFAULT_GEMINI_MODEL);
    assert.equal(
      resolveGeminiModel(undefined, { GEMINI_MODEL: "gemini-3.5-flash-lite" }),
      "gemini-3.5-flash-lite",
    );
    assert.equal(
      resolveGeminiModel("gemini-4-carbon", { GEMINI_MODEL: "gemini-3.5-flash-lite" }),
      "gemini-4-carbon",
    );
  });
});

describe("buildGeminiDeclarations", () => {
  it("omits write_file in read-only plan mode", () => {
    const readOnly = buildGeminiDeclarations(false).map((d) => d.name);
    assert.deepEqual(readOnly, ["list_files", "read_file"]);

    const editable = buildGeminiDeclarations(true).map((d) => d.name);
    assert.deepEqual(editable, ["list_files", "read_file", "write_file"]);
  });
});

describe("workspace tools safety", () => {
  it("blocks path traversal outside workspace root", () => {
    assert.throws(
      () => resolveSafePath("/tmp/my-agent", "../etc/passwd"),
      /escapes workspace root/,
    );
    assert.throws(
      () => resolveSafePath("/tmp/my-agent", "/etc/passwd"),
      /escapes workspace root/,
    );
  });

  it("lists, reads, writes, and enforces read-only mode", async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), "my-agent-test-"));
    try {
      await writeFile(path.join(tmpDir, "sample.py"), "x = 1\n", "utf8");

      const files = await listWorkspaceFiles(tmpDir);
      assert.deepEqual(files, ["sample.py"]);

      const content = await readWorkspaceFile(tmpDir, "sample.py");
      assert.equal(content, "x = 1\n");

      await assert.rejects(
        () => writeWorkspaceFile(tmpDir, "sample.py", "x = 2\n", false),
        /read-only/,
      );

      await writeWorkspaceFile(tmpDir, "sample.py", "x = 2\n", true);
      assert.equal(await readWorkspaceFile(tmpDir, "sample.py"), "x = 2\n");

      const toolResult = await executeWorkspaceTool(
        tmpDir,
        "read_file",
        { path: "sample.py" },
        false,
      );
      assert.deepEqual(toolResult, { path: "sample.py", content: "x = 2\n" });
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });
});

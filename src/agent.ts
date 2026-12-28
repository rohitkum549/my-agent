import { query } from "@anthropic-ai/claude-agent-sdk";
import {
  buildAgentOptions,
  formatUsage,
  parseCliArgs,
  resolveAuthProvider,
} from "./config.js";
import { formatSdkMessage } from "./format.js";

async function main(): Promise<void> {
  const config = parseCliArgs(process.argv.slice(2));

  if (config.help) {
    console.log(formatUsage());
    return;
  }

  const provider = resolveAuthProvider(process.env);
  const options = buildAgentOptions(config, process.env, process.cwd());

  if (config.dryRun) {
    console.log(
      JSON.stringify(
        {
          authProvider: provider ?? "missing",
          prompt: config.prompt,
          options,
        },
        null,
        2,
      ),
    );
    return;
  }

  if (!provider) {
    console.error(
      [
        "Missing authentication credentials.",
        "Set ANTHROPIC_API_KEY (or configure Bedrock/AWS/Vertex/Foundry env vars).",
        "Tip: copy .env.example to .env and run with `node --env-file=.env` or export the variable in your shell.",
        "To inspect resolved configuration without calling the API, run: npm run agent:dry-run",
      ].join("\n"),
    );
    process.exitCode = 1;
    return;
  }

  console.log(`Starting agent (auth: ${provider}, target: ${config.target})...`);

  let failed = false;
  for await (const message of query({ prompt: config.prompt, options })) {
    const formatted = formatSdkMessage(message);
    for (const line of formatted.lines) {
      console.log(line);
    }
    if (formatted.failed) {
      failed = true;
    }
  }

  if (failed) {
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Agent failed: ${message}`);
  process.exitCode = 1;
});

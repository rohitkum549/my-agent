import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  GoogleGenAI,
  Type,
  type Content,
  type FunctionDeclaration,
  type Part,
} from "@google/genai";
import {
  DEFAULT_SYSTEM_PROMPT,
  formatUsage,
  parseCliArgs,
} from "./config.js";
import {
  listWorkspaceFiles,
  readWorkspaceFile,
  writeWorkspaceFile,
} from "./tools.js";

export const DEFAULT_GEMINI_MODEL = "gemini-helium";

export function resolveGeminiApiKey(
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  const geminiKey = env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    return geminiKey;
  }
  const googleKey = env.GOOGLE_API_KEY?.trim();
  if (googleKey) {
    return googleKey;
  }
  return null;
}

export function resolveGeminiModel(
  cliModel: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
): string {
  return cliModel?.trim() || env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
}

export function buildGeminiDeclarations(
  allowEdits: boolean,
): FunctionDeclaration[] {
  const declarations: FunctionDeclaration[] = [
    {
      name: "list_files",
      description:
        "List files in the repository workspace (excludes .git, node_modules, dist, and __pycache__).",
      parameters: {
        type: Type.OBJECT,
        properties: {
          directory: {
            type: Type.STRING,
            description: "Optional subdirectory relative to workspace root (default: '.').",
          },
        },
      },
    },
    {
      name: "read_file",
      description: "Read the UTF-8 contents of a file inside the workspace.",
      parameters: {
        type: Type.OBJECT,
        properties: {
          path: {
            type: Type.STRING,
            description: "Relative path to the file inside the workspace.",
          },
        },
        required: ["path"],
      },
    },
  ];

  if (allowEdits) {
    declarations.push({
      name: "write_file",
      description: "Write the complete updated UTF-8 contents of a file inside the workspace.",
      parameters: {
        type: Type.OBJECT,
        properties: {
          path: {
            type: Type.STRING,
            description: "Relative path to the file inside the workspace.",
          },
          content: {
            type: Type.STRING,
            description: "Complete updated file content.",
          },
        },
        required: ["path", "content"],
      },
    });
  }

  return declarations;
}

function getStringArg(
  args: Record<string, unknown> | undefined,
  key: string,
  required: true,
): string;
function getStringArg(
  args: Record<string, unknown> | undefined,
  key: string,
  required: false,
): string | undefined;
function getStringArg(
  args: Record<string, unknown> | undefined,
  key: string,
  required: boolean,
): string | undefined {
  const value = args?.[key];
  if (typeof value === "string") {
    return value;
  }
  if (required) {
    throw new Error(`Missing required string argument "${key}"`);
  }
  return undefined;
}

export async function executeWorkspaceTool(
  cwd: string,
  name: string,
  args: Record<string, unknown> | undefined,
  allowEdits: boolean,
): Promise<Record<string, unknown>> {
  switch (name) {
    case "list_files": {
      const directory = getStringArg(args, "directory", false) ?? ".";
      const files = await listWorkspaceFiles(cwd, directory);
      return { files };
    }
    case "read_file": {
      const filePath = getStringArg(args, "path", true);
      const content = await readWorkspaceFile(cwd, filePath);
      return { path: filePath, content };
    }
    case "write_file": {
      const filePath = getStringArg(args, "path", true);
      const content = getStringArg(args, "content", true);
      const message = await writeWorkspaceFile(cwd, filePath, content, allowEdits);
      return { message };
    }
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

async function main(): Promise<void> {
  const config = parseCliArgs(process.argv.slice(2));

  if (config.help) {
    console.log(
      formatUsage().replace("npm run agent --", "npm run agent:gemini --"),
    );
    return;
  }

  const apiKey = resolveGeminiApiKey(process.env);
  const model = resolveGeminiModel(config.model, process.env);
  const allowEdits = config.permissionMode !== "plan";
  const declarations = buildGeminiDeclarations(allowEdits);

  if (config.dryRun) {
    console.log(
      JSON.stringify(
        {
          provider: "gemini",
          authConfigured: Boolean(apiKey),
          model,
          allowEdits,
          tools: declarations.map((decl) => decl.name),
          prompt: config.prompt,
          maxTurns: config.maxTurns,
        },
        null,
        2,
      ),
    );
    return;
  }

  if (!apiKey) {
    console.error(
      [
        "Missing Gemini authentication credentials.",
        "Set GEMINI_API_KEY (or GOOGLE_API_KEY) in your environment.",
        "Tip: copy .env.example to .env and run with `node --env-file=.env` or export the variable in your shell.",
        "To inspect resolved configuration without calling the API, run: npm run agent:gemini:dry-run",
      ].join("\n"),
    );
    process.exitCode = 1;
    return;
  }

  const ai = new GoogleGenAI({ apiKey });
  const contents: Content[] = [{ role: "user", parts: [{ text: config.prompt }] }];
  const cwd = process.cwd();
  const startedAt = Date.now();

  console.log(
    `Starting Gemini agent (model: ${model}, mode: ${config.permissionMode}, target: ${config.target})...`,
  );

  for (let turn = 1; turn <= config.maxTurns; turn += 1) {
    const response = await ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction: DEFAULT_SYSTEM_PROMPT,
        tools: [{ functionDeclarations: declarations }],
      },
    });

    const candidateContent = response.candidates?.[0]?.content;
    if (candidateContent) {
      contents.push(candidateContent);
    }

    const parts = candidateContent?.parts ?? [];
    for (const part of parts) {
      if (typeof part.text === "string" && part.text.trim().length > 0) {
        console.log(part.text.trim());
      }
    }

    const calls = response.functionCalls ?? [];
    if (calls.length === 0) {
      const durationSec = ((Date.now() - startedAt) / 1000).toFixed(2);
      console.log(`Done: success (turns: ${turn}, duration: ${durationSec}s)`);
      return;
    }

    const responseParts: Part[] = [];
    for (const call of calls) {
      const toolName = call.name ?? "";
      console.log(`Tool: ${toolName}`);
      try {
        const result = await executeWorkspaceTool(
          cwd,
          toolName,
          call.args,
          allowEdits,
        );
        responseParts.push({
          functionResponse: {
            name: toolName,
            ...(call.id ? { id: call.id } : {}),
            response: result,
          },
        });
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        responseParts.push({
          functionResponse: {
            name: toolName,
            ...(call.id ? { id: call.id } : {}),
            response: { error: message },
          },
        });
      }
    }

    contents.push({ role: "user", parts: responseParts });
  }

  const durationSec = ((Date.now() - startedAt) / 1000).toFixed(2);
  console.error(
    `Done: error_max_turns (turns: ${config.maxTurns}, duration: ${durationSec}s)`,
  );
  process.exitCode = 1;
}

const isDirectRun =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Gemini agent failed: ${message}`);
    process.exitCode = 1;
  });
}

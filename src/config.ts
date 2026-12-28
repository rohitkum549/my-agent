import type { Options, PermissionMode } from "@anthropic-ai/claude-agent-sdk";

export type AuthProvider =
  | "anthropic"
  | "bedrock"
  | "anthropic-aws"
  | "vertex"
  | "foundry";

export type SafePermissionMode = Extract<
  PermissionMode,
  "default" | "acceptEdits" | "plan" | "dontAsk"
>;

export interface CliConfig {
  prompt: string;
  target: string;
  permissionMode: SafePermissionMode;
  allowBash: boolean;
  maxTurns: number;
  maxBudgetUsd: number | undefined;
  model: string | undefined;
  dryRun: boolean;
  help: boolean;
}

export const DEFAULT_TARGET = "utils.py";
export const DEFAULT_ALLOWED_TOOLS = ["Read", "Glob"] as const;
export const DEFAULT_MAX_TURNS = 12;
export const DEFAULT_SYSTEM_PROMPT =
  "You are a senior software engineer. Identify root-cause crash bugs carefully, apply minimal defensive fixes that preserve existing function signatures, and briefly summarize what you changed.";

const ALLOWED_PERMISSION_MODES: readonly SafePermissionMode[] = [
  "default",
  "acceptEdits",
  "plan",
  "dontAsk",
];

function isTruthyFlag(value: string | undefined): boolean {
  return value === "1" || value === "true";
}

export function buildDefaultPrompt(target: string): string {
  return `Review ${target} for bugs that would cause crashes. Fix any issues you find.`;
}

export function resolveAuthProvider(
  env: NodeJS.ProcessEnv = process.env,
): AuthProvider | null {
  if (env.ANTHROPIC_API_KEY && env.ANTHROPIC_API_KEY.trim().length > 0) {
    return "anthropic";
  }
  if (isTruthyFlag(env.CLAUDE_CODE_USE_BEDROCK)) {
    return "bedrock";
  }
  if (
    isTruthyFlag(env.CLAUDE_CODE_USE_ANTHROPIC_AWS) &&
    env.ANTHROPIC_AWS_WORKSPACE_ID &&
    env.ANTHROPIC_AWS_WORKSPACE_ID.trim().length > 0
  ) {
    return "anthropic-aws";
  }
  if (isTruthyFlag(env.CLAUDE_CODE_USE_VERTEX)) {
    return "vertex";
  }
  if (isTruthyFlag(env.CLAUDE_CODE_USE_FOUNDRY)) {
    return "foundry";
  }
  return null;
}

function readFlagValue(args: string[], index: number, flag: string): string {
  const value = args[index + 1];
  if (value === undefined || value.startsWith("--")) {
    throw new Error(`Missing value for ${flag}`);
  }
  return value;
}

function parsePositiveNumber(raw: string, flag: string): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Invalid value for ${flag}: expected a positive number`);
  }
  return parsed;
}

function parsePositiveInt(raw: string, flag: string): number {
  const parsed = parsePositiveNumber(raw, flag);
  if (!Number.isInteger(parsed)) {
    throw new Error(`Invalid value for ${flag}: expected a positive integer`);
  }
  return parsed;
}

export function parseCliArgs(argv: string[]): CliConfig {
  let target = DEFAULT_TARGET;
  let customPrompt: string | undefined;
  let permissionMode: SafePermissionMode = "acceptEdits";
  let allowBash = false;
  let maxTurns = DEFAULT_MAX_TURNS;
  let maxBudgetUsd: number | undefined;
  let model: string | undefined;
  let dryRun = false;
  let help = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === undefined) {
      continue;
    }

    switch (arg) {
      case "--help":
      case "-h":
        help = true;
        break;
      case "--dry-run":
        dryRun = true;
        break;
      case "--allow-bash":
        allowBash = true;
        break;
      case "--target":
        target = readFlagValue(argv, i, "--target");
        i += 1;
        break;
      case "--prompt":
        customPrompt = readFlagValue(argv, i, "--prompt");
        i += 1;
        break;
      case "--mode": {
        const mode = readFlagValue(argv, i, "--mode");
        if (!ALLOWED_PERMISSION_MODES.includes(mode as SafePermissionMode)) {
          throw new Error(
            `Invalid value for --mode: "${mode}". Expected one of: ${ALLOWED_PERMISSION_MODES.join(", ")}`,
          );
        }
        permissionMode = mode as SafePermissionMode;
        i += 1;
        break;
      }
      case "--max-turns":
        maxTurns = parsePositiveInt(
          readFlagValue(argv, i, "--max-turns"),
          "--max-turns",
        );
        i += 1;
        break;
      case "--max-budget-usd":
        maxBudgetUsd = parsePositiveNumber(
          readFlagValue(argv, i, "--max-budget-usd"),
          "--max-budget-usd",
        );
        i += 1;
        break;
      case "--model":
        model = readFlagValue(argv, i, "--model");
        i += 1;
        break;
      default:
        throw new Error(`Unknown flag: ${arg}. Run with --help for usage.`);
    }
  }

  return {
    prompt: customPrompt ?? buildDefaultPrompt(target),
    target,
    permissionMode,
    allowBash,
    maxTurns,
    maxBudgetUsd,
    model,
    dryRun,
    help,
  };
}

export function buildAgentOptions(
  config: CliConfig,
  env: NodeJS.ProcessEnv = process.env,
  cwd: string = process.cwd(),
): Options {
  const allowedTools: string[] = [...DEFAULT_ALLOWED_TOOLS];
  if (config.allowBash) {
    allowedTools.push("Bash");
  }

  const options: Options = {
    cwd,
    allowedTools,
    permissionMode: config.permissionMode,
    maxTurns: config.maxTurns,
    systemPrompt: DEFAULT_SYSTEM_PROMPT,
  };

  const resolvedModel = config.model ?? env.ANTHROPIC_MODEL?.trim();
  if (resolvedModel) {
    options.model = resolvedModel;
  }

  if (config.maxBudgetUsd !== undefined) {
    options.maxBudgetUsd = config.maxBudgetUsd;
  }

  return options;
}

export function formatUsage(): string {
  return [
    "Usage: npm run agent -- [options]",
    "",
    "Options:",
    `  --target <path>         Target file to review (default: ${DEFAULT_TARGET})`,
    "  --prompt <text>         Custom prompt (overrides --target default prompt)",
    "  --mode <mode>           Permission mode: default | acceptEdits | plan | dontAsk",
    "  --allow-bash            Pre-approve Bash in addition to Read and Glob",
    `  --max-turns <n>         Maximum agent loop turns (default: ${DEFAULT_MAX_TURNS})`,
    "  --max-budget-usd <usd>  Optional cost cap in USD",
    "  --model <name>          Optional model override (defaults to ANTHROPIC_MODEL or SDK default)",
    "  --dry-run               Print resolved configuration and auth status without calling Claude",
    "  -h, --help              Show this help message",
  ].join("\n");
}

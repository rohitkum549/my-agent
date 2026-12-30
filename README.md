# my-agent

Autonomous bug-finding and fixing agent supporting **both** the **Claude Agent SDK** (`@anthropic-ai/claude-agent-sdk`) and the **Gemini API** (`@google/genai`).

This project starts from the official [Claude Agent SDK Quickstart](https://code.claude.com/docs/en/agent-sdk/quickstart) and adds a parallel Gemini function-calling runner so you can run the same autonomous workflow with either provider.

## Project Structure

| Path | Purpose |
|---|---|
| [`src/agent.ts`](src/agent.ts) | **Claude** runner using `query()` from `@anthropic-ai/claude-agent-sdk` |
| [`src/gemini-agent.ts`](src/gemini-agent.ts) | **Gemini** runner using `@google/genai` function calling |
| [`src/tools.ts`](src/tools.ts) | Path-safe workspace tools (`list_files`, `read_file`, `write_file`) for Gemini |
| [`src/config.ts`](src/config.ts) | Shared CLI flag parser, Claude auth detector, and typed `Options` builder |
| [`src/format.ts`](src/format.ts) | Human-readable formatter for Claude Agent SDK stream events |
| [`utils.py`](utils.py) | Intentional buggy sample file (`calculate_average`, `get_user_name`) |
| [`tests/agent.test.ts`](tests/agent.test.ts) | Unit tests for config, Claude auth, and message formatting |
| [`tests/gemini.test.ts`](tests/gemini.test.ts) | Unit tests for Gemini config, declarations, and workspace tool safety |
| [`.env.example`](.env.example) | Environment variable template for both Anthropic and Gemini |

## Supported Providers

| Provider | Runner Command | Dry-Run Command | Secret Env Var | Default Model |
|---|---|---|---|---|
| **Claude Agent SDK** | `npm run agent` | `npm run agent:dry-run` | `ANTHROPIC_API_KEY` (or Bedrock/AWS/Vertex/Foundry) | SDK default (`ANTHROPIC_MODEL`) |
| **Gemini (`@google/genai`)** | `npm run agent:gemini` | `npm run agent:gemini:dry-run` | `GEMINI_API_KEY` (or `GOOGLE_API_KEY`) | `gemini-helium` (`GEMINI_MODEL`) |

## Quickstart

### 1. Install dependencies

```bash
npm install
```

### 2. Configure credentials

Copy [`.env.example`](.env.example) to `.env` or export the key for the provider you want to run:

```bash
# Option A: Gemini
export GEMINI_API_KEY="your-gemini-api-key"
npm run agent:gemini

# Option B: Claude
export ANTHROPIC_API_KEY="your-anthropic-api-key"
npm run agent
```

To load variables from a `.env` file directly:

```bash
node --env-file=.env --import tsx src/gemini-agent.ts
node --env-file=.env --import tsx src/agent.ts
```

## CLI Options (Shared by Both Runners)

| Flag | Default | Description |
|---|---|---|
| `--target <path>` | `utils.py` | Target file for the default review-and-fix prompt |
| `--prompt <text>` | generated from `--target` | Custom natural-language task prompt |
| `--mode <mode>` | `acceptEdits` | Permission mode (`plan` is read-only; `write_file` is hidden and blocked for Gemini) |
| `--allow-bash` | `false` | Pre-approve `Bash` (Claude runner only) |
| `--max-turns <n>` | `12` | Maximum turns before stopping |
| `--max-budget-usd <usd>` | unset | Optional spend cap in USD (Claude runner only) |
| `--model <name>` | provider default | Override model ID (e.g., `gemini-3.5-flash-lite`, `gemini-4-carbon`, `claude-sonnet-4-6`) |
| `--dry-run` | `false` | Print resolved config and auth status without calling the API |
| `-h, --help` | — | Display usage information |

## Development Scripts

| Command | Description |
|---|---|
| `npm run typecheck` | Run strict TypeScript type checking (`tsc --noEmit`) |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm test` | Run all unit tests via `node:test` and `tsx` |
| `npm run agent` / `agent:dry-run` | Run or dry-run the Claude Agent SDK runner |
| `npm run agent:gemini` / `agent:gemini:dry-run` | Run or dry-run the Gemini runner |

## GitHub Actions

[`.github/workflows/agent.yml`](.github/workflows/agent.yml) runs:

- **CI (`push` / `pull_request` to `main`)**: `typecheck`, `build`, `test`, `agent:dry-run`, and `agent:gemini:dry-run` (no API keys needed).
- **Manual run (`workflow_dispatch`)**: choose `provider: gemini` or `provider: claude`, with optional `target`, `prompt`, `mode` (default: `plan`), `model`, and `max_budget_usd`.

| Provider | GitHub Environment | Secret Name |
|---|---|---|
| `claude` | `ANTHROPIC_API_KEY` (or Repository Secret) | `ANTHROPIC_API_KEY` |
| `gemini` | `GEMINI_API_KEY` (or Repository Secret) | `GEMINI_API_KEY` |

> **Security:** Never store API keys in Actions **Variables** or **GitHub Pages**. GitHub encrypts secrets as write-only and injects them automatically inside the Actions runner.

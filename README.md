# my-agent

Autonomous bug-finding and fixing agent built with the **Claude Agent SDK** (`@anthropic-ai/claude-agent-sdk`) and TypeScript.

This project implements the official [Claude Agent SDK Quickstart](https://code.claude.com/docs/en/agent-sdk/quickstart) with production-ready structure: strict TypeScript types, authentication provider validation, safe CLI flags, `--dry-run` inspection, streaming output formatting, and unit tests.

## Project Structure

| Path | Purpose |
|---|---|
| [`src/agent.ts`](src/agent.ts) | Main entrypoint running the `query()` agent loop |
| [`src/config.ts`](src/config.ts) | CLI flag parser, auth provider detector, and typed `Options` builder |
| [`src/format.ts`](src/format.ts) | Human-readable formatter for assistant reasoning, tool calls, and results |
| [`utils.py`](utils.py) | Intentional buggy sample file (`calculate_average`, `get_user_name`) |
| [`tests/agent.test.ts`](tests/agent.test.ts) | Unit tests using Node's built-in `node:test` runner |
| [`.env.example`](.env.example) | Environment variable template for Anthropic and cloud providers |

## Prerequisites

- **Node.js** `18.14+` (developed on `v22.23.5`)
- An **Anthropic API key** (or configured Bedrock, AWS, Vertex AI, or Microsoft Foundry credentials)

## Quickstart

### 1. Install dependencies

```bash
npm install
```

### 2. Configure authentication

Set `ANTHROPIC_API_KEY` in your shell:

```bash
export ANTHROPIC_API_KEY="your-api-key"
```

Or copy [`.env.example`](.env.example) to `.env` and pass `--env-file=.env` (the SDK does not load `.env` files automatically):

```bash
cp .env.example .env
node --env-file=.env --import tsx src/agent.ts
```

Supported third-party provider flags:

| Provider | Required Environment Variables |
|---|---|
| Anthropic API | `ANTHROPIC_API_KEY` |
| Amazon Bedrock | `CLAUDE_CODE_USE_BEDROCK=1` (+ AWS credentials) |
| Claude Platform on AWS | `CLAUDE_CODE_USE_ANTHROPIC_AWS=1`, `ANTHROPIC_AWS_WORKSPACE_ID` (+ AWS credentials) |
| Google Cloud / Vertex AI | `CLAUDE_CODE_USE_VERTEX=1` (+ GCP credentials) |
| Microsoft Foundry | `CLAUDE_CODE_USE_FOUNDRY=1` (+ Azure credentials) |

### 3. Run the agent

Preview the resolved configuration without calling Claude:

```bash
npm run agent:dry-run
```

Run the agent against [`utils.py`](utils.py) (which has two intentional crash bugs: division by zero on `calculate_average([])` and `TypeError` on `get_user_name(None)`):

```bash
npm run agent
```

## CLI Options

| Flag | Default | Description |
|---|---|---|
| `--target <path>` | `utils.py` | Target file for the default review-and-fix prompt |
| `--prompt <text>` | generated from `--target` | Custom natural-language task prompt |
| `--mode <mode>` | `acceptEdits` | Permission mode (`default`, `acceptEdits`, `plan`, `dontAsk`) |
| `--allow-bash` | `false` | Pre-approve `Bash` in addition to `Read` and `Glob` |
| `--max-turns <n>` | `12` | Maximum turns before stopping |
| `--max-budget-usd <usd>` | unset | Optional spend cap in USD |
| `--model <name>` | `ANTHROPIC_MODEL` or SDK default | Override the Claude model |
| `--dry-run` | `false` | Print resolved config and auth status without calling the API |
| `-h, --help` | — | Display usage information |

### Example custom runs

```bash
# Plan-only review (no edits applied)
npm run agent -- --mode plan --target utils.py

# Custom prompt with Bash enabled and a spend cap
npm run agent -- --allow-bash --max-budget-usd 0.50 --prompt "Write unit tests for utils.py, run them, and fix any failures."
```

## Development Scripts

| Command | Description |
|---|---|
| `npm run typecheck` | Run strict TypeScript type checking (`tsc --noEmit`) |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm test` | Run unit tests via `node:test` and `tsx` |
| `npm run agent` | Execute the agent directly via `tsx` |
| `npm run agent:dry-run` | Inspect resolved agent config and auth status without API calls |

## GitHub Actions

This repo includes [`.github/workflows/agent.yml`](.github/workflows/agent.yml):

- **CI (`push` / `pull_request` to `main`)**: runs `typecheck`, `build`, `test`, and `agent:dry-run` (no API key needed).
- **Manual run (`workflow_dispatch`)**: runs the live Claude Agent using the `ANTHROPIC_API_KEY` GitHub Environment (with configurable `target`, `prompt`, `mode` defaulting to `plan`, and `max_budget_usd`).

> **Security:** Store `ANTHROPIC_API_KEY` as a secret inside **Settings → Environments → `ANTHROPIC_API_KEY`** (or **Settings → Secrets and variables → Actions → Repository secrets**). Never store API keys in Actions **Variables** or **GitHub Pages**.
> GitHub encrypts secrets as write-only, so external tools cannot read their values—GitHub Actions injects them automatically at runtime inside the runner.


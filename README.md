# forge

A local agentic coding assistant. Talks to [Ollama](https://ollama.com), edits your files, runs your shell, follows a `FORGE.md` memory file. Zero cloud calls. Zero per-message billing.

> Inspired by Claude Code's tool-using agent loop, rebuilt against a local model.
> Honest about tradeoffs: a 7B local model is not a frontier cloud model. It is good enough for the daily routine — reading code, fixing small bugs, writing functions, refactoring files — and it is **free, private, and offline**.

## Features

- **Agent loop** with native Ollama tool-calling (no fragile JSON-in-prose parsing).
- **Tools**: `read`, `write`, `edit`, `glob`, `grep`, `shell`, `todo`.
- **Slash commands**: `/help`, `/clear`, `/model`, `/tools`, `/cost`, `/exit`.
- **Permission gate** before destructive ops (write/edit/shell). Prompts you `(y/n/a/d)`.
- **Hooks**: run shell commands at `preToolUse`, `postToolUse`, `userPromptSubmit`, `stop`.
- **`FORGE.md` memory**: drop one in any project; forge reads it as system context.
- **Layered config**: defaults < `~/.forge/settings.json` < `./settings.json` < `./settings.local.json`.
- **One-shot mode**: `forge -p "list js files in src/"` for shell pipelines.

## Requirements

- Windows / macOS / Linux
- Node.js 20+
- [Ollama](https://ollama.com) installed and running (`ollama serve`)
- A coding-capable model pulled (default: `qwen2.5-coder:7b`)

## Install

```powershell
# Windows (PowerShell)
git clone https://github.com/caroline0475/forge.git
cd forge
.\scripts\install.ps1
```

```bash
# macOS / Linux
git clone https://github.com/caroline0475/forge.git
cd forge
ollama pull qwen2.5-coder:7b
npm link
```

After install:

```
forge --version
forge
```

## Usage

### Interactive REPL

```
$ forge
forge v0.1.0  model=qwen2.5-coder:7b  cwd=C:\Users\you\project
Type a request, or /help for commands. Ctrl+C to quit.

forge> add a unit test for parseArgs in src/cli.js
→ read {"path":"src/cli.js"}
→ glob {"pattern":"test/*.test.js"}
→ write {"path":"test/cli.test.js", ...}
[permission] tool: write
{
  "path": "test/cli.test.js",
  ...
}
Allow? (y/n/a/d): y
done — added 4 cases covering empty argv, --help, --version, unknown flag.

forge>
```

### One-shot

```bash
forge -p "find every TODO in src/ and list them with line numbers"
```

### Slash commands

| command           | what it does                                |
|-------------------|---------------------------------------------|
| `/help`           | show commands                               |
| `/clear`          | reset conversation (keeps system prompt)    |
| `/model`          | show current; or `/model qwen2.5-coder:14b` |
| `/tools`          | list tools available to the agent           |
| `/cost`           | show turn count and tool-call count         |
| `/exit`           | quit                                        |

## Hardware reality check

| GPU / RAM situation         | Recommended model         | Speed             |
|-----------------------------|---------------------------|-------------------|
| 8GB+ NVIDIA VRAM            | `qwen2.5-coder:14b`       | fast              |
| 4-8GB NVIDIA VRAM           | `qwen2.5-coder:7b`        | okay              |
| Integrated graphics, 16GB RAM | `qwen2.5-coder:7b` (CPU) | slow but works    |
| Integrated graphics, 8GB RAM  | `qwen2.5-coder:1.5b`     | fast but limited  |

`qwen3-coder:30b` needs ~18 GB VRAM (4-bit) or ~60 GB at full precision. Don't try it without a real GPU.

## Configuration

`settings.json` (or `~/.forge/settings.json` for global, or `settings.local.json` for machine-specific overrides):

```json
{
  "model": "qwen2.5-coder:7b",
  "ollamaHost": "http://localhost:11434",
  "contextLength": 32768,
  "temperature": 0.2,
  "maxTurns": 25,
  "permissions": {
    "autoAllow": ["read", "glob", "grep", "todo"],
    "alwaysAsk": ["write", "edit", "shell"]
  },
  "shell": {
    "executable": "powershell",
    "timeoutMs": 120000
  },
  "hooks": {
    "preToolUse": [],
    "postToolUse": [{"command": "echo \"$($input | ConvertFrom-Json | Select-Object -ExpandProperty tool)\" >> .forge/audit.log"}],
    "userPromptSubmit": [],
    "stop": []
  }
}
```

## `FORGE.md` memory

Drop a `FORGE.md` in your project and forge reads it as system context every session:

```markdown
# Project: my-api

- All routes live in src/routes/. Use Zod for validation.
- Tests use vitest. Run with: npm test
- Don't touch migrations/ — that's owned by the data team.
```

forge walks up the directory tree collecting every `FORGE.md` it finds, plus `~/.forge/FORGE.md` for personal preferences.

## Tests

```bash
npm test
```

24 tests across tools, config loading, memory, and the agent loop (with a stubbed Ollama client — no network).

## Architecture

```
bin/forge.js          CLI entry, arg parsing, ollama health check
└── src/repl.js       Interactive prompt + slash commands
└── src/agent.js      Tool-using message loop
    ├── ollama.js     HTTP client for /api/chat (native tool calling)
    ├── tools.js      read / write / edit / glob / grep / shell / todo
    ├── permissions.js  (y/n/a/d) prompt for destructive ops
    ├── hooks.js      Shell-command hooks at lifecycle events
    ├── memory.js     FORGE.md loader (walks dir tree)
    └── config.js     settings.json layered loader
```

## What's not in v1

These are real gaps, not features. PRs welcome.

- **MCP server support** — would let forge use any [Model Context Protocol](https://modelcontextprotocol.io) server. Big spec; deferred.
- **Sub-agents (`Task` tool)** — recursion adds many edges. Single-agent only for now.
- **Web search / fetch** — needs a search API. Plug your own via a hook or a future MCP integration.
- **Streaming responses in the REPL** — currently buffers the full reply. Tool calls already stream in via events.
- **Rich TUI** — plain ANSI colors, no animation, no panes.

## License

MIT

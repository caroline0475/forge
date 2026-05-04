# forge — project memory

This is the forge project itself. Use this file as a quick reference when working on it.

## Layout
- `bin/forge.js` — CLI entry
- `src/agent.js` — agent loop (tool-calling)
- `src/ollama.js` — Ollama HTTP client
- `src/tools.js` — all tool definitions in one file
- `src/repl.js` — interactive REPL with slash commands
- `src/{config,memory,hooks,permissions}.js` — supporting modules
- `test/*.test.js` — node:test based suite (no extra deps)

## Conventions
- Pure ESM (`"type": "module"`). Use `node:` import prefixes for built-ins.
- No runtime dependencies. Keep it that way unless there's a strong reason.
- Tests must work offline — stub `agent.client.chat` for agent tests.
- Tools take `(args, ctx)` where `ctx = { cwd, config, todos }`.

## Run
- Tests: `npm test`
- REPL: `node bin/forge.js` (or `forge` after `npm link`)
- One-shot: `node bin/forge.js -p "your prompt"`

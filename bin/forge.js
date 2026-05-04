#!/usr/bin/env node
// forge — local agentic coding assistant CLI

import { loadConfig } from "../src/config.js";
import { startRepl } from "../src/repl.js";
import { OllamaClient } from "../src/ollama.js";
import { Agent } from "../src/agent.js";

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--help" || a === "-h") args.help = true;
    else if (a === "--version" || a === "-v") args.version = true;
    else if (a === "--model" || a === "-m") args.model = argv[++i];
    else if (a === "--cwd") args.cwd = argv[++i];
    else if (a === "--print" || a === "-p") args.print = true;
    else if (a === "--host") args.host = argv[++i];
    else args._.push(a);
  }
  return args;
}

const HELP = `forge — local agentic coding assistant

usage:
  forge                        start interactive REPL
  forge "do the thing"         one-shot: send prompt, print final reply, exit
  forge -p "list js files"     same as above (--print)

options:
  -m, --model <name>           override model (default from settings.json)
  --host <url>                 ollama host (default http://localhost:11434)
  --cwd <path>                 working directory (default: current)
  -h, --help                   show this help
  -v, --version                show version

config:
  ./settings.json or ~/.forge/settings.json
  ./settings.local.json (gitignored, machine-specific)

memory:
  drop a FORGE.md in your project — forge reads it as system context.
`;

async function main() {
  const args = parseArgs(process.argv);
  if (args.help) { process.stdout.write(HELP); return; }
  if (args.version) { process.stdout.write("forge 0.1.0\n"); return; }

  const cwd = args.cwd ? args.cwd : process.cwd();
  const config = await loadConfig(cwd);
  if (args.model) config.model = args.model;
  if (args.host) config.ollamaHost = args.host;

  // Ollama health check
  const probe = new OllamaClient({ host: config.ollamaHost, model: config.model });
  if (!(await probe.ping())) {
    process.stderr.write(`\n[forge] Cannot reach Ollama at ${config.ollamaHost}.\n`);
    process.stderr.write(`[forge] Start it with: ollama serve  (or install from https://ollama.com)\n\n`);
    process.exit(2);
  }
  const models = await probe.listModels();
  if (!models.includes(config.model)) {
    process.stderr.write(`\n[forge] Model '${config.model}' not pulled. Available: ${models.join(", ") || "(none)"}\n`);
    process.stderr.write(`[forge] Pull with: ollama pull ${config.model}\n\n`);
    process.exit(3);
  }

  const prompt = args._.join(" ").trim();
  if (prompt || args.print) {
    if (!prompt) { process.stderr.write("[forge] --print requires a prompt\n"); process.exit(1); }
    const agent = new Agent({
      config, cwd,
      onEvent: (ev) => {
        if (ev.type === "tool_call") process.stderr.write(`→ ${ev.name} ${JSON.stringify(ev.args).slice(0, 200)}\n`);
        if (ev.type === "tool_result") process.stderr.write(`← ${typeof ev.result === "string" ? ev.result.slice(0, 200) : JSON.stringify(ev.result).slice(0, 200)}\n`);
      },
    });
    await agent.init();
    const final = await agent.send(prompt);
    process.stdout.write(final + "\n");
    return;
  }

  await startRepl({ config, cwd });
}

main().catch((err) => {
  process.stderr.write(`[forge] ${err.stack || err.message}\n`);
  process.exit(1);
});

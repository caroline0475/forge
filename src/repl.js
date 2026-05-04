// Interactive REPL with slash commands.

import readline from "node:readline";
import { Agent } from "./agent.js";
import { allTools } from "./tools.js";

const C = {
  reset: "\x1b[0m",
  dim: "\x1b[2m",
  bold: "\x1b[1m",
  cyan: "\x1b[36m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  red: "\x1b[31m",
  blue: "\x1b[34m",
  magenta: "\x1b[35m",
};

const COMMANDS = {
  "/help": "Show this help",
  "/clear": "Reset conversation (keep system prompt)",
  "/model": "Show or change model: /model qwen2.5-coder:7b",
  "/tools": "List available tools",
  "/cost": "Show turn / tool-call counts",
  "/exit": "Quit forge",
};

function fmtToolArgs(args) {
  const s = JSON.stringify(args);
  return s.length > 120 ? s.slice(0, 120) + "..." : s;
}

function fmtResult(r) {
  const s = typeof r === "string" ? r : JSON.stringify(r);
  if (s.length > 400) {
    return s.slice(0, 400) + `\n${C.dim}... (${s.length - 400} more chars truncated)${C.reset}`;
  }
  return s;
}

function printEvent(ev) {
  if (ev.type === "turn_start") {
    process.stdout.write(`${C.dim}— turn ${ev.turn} —${C.reset}\n`);
  } else if (ev.type === "assistant_text" && ev.text) {
    process.stdout.write(`${C.cyan}${ev.text}${C.reset}\n`);
  } else if (ev.type === "tool_call") {
    process.stdout.write(`${C.yellow}→ ${ev.name}${C.reset} ${C.dim}${fmtToolArgs(ev.args)}${C.reset}\n`);
  } else if (ev.type === "tool_result") {
    process.stdout.write(`${C.dim}${fmtResult(ev.result)}${C.reset}\n`);
  } else if (ev.type === "max_turns") {
    process.stdout.write(`${C.red}${ev.message}${C.reset}\n`);
  }
}

export async function startRepl({ config, cwd }) {
  const agent = new Agent({ config, cwd, onEvent: printEvent });
  await agent.init();

  process.stdout.write(`${C.bold}forge${C.reset} ${C.dim}v0.1.0  model=${config.model}  cwd=${cwd}${C.reset}\n`);
  process.stdout.write(`${C.dim}Type a request, or /help for commands. Ctrl+C to quit.${C.reset}\n\n`);

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: `${C.green}forge>${C.reset} `,
  });
  rl.prompt();

  rl.on("line", async (raw) => {
    const line = raw.trim();
    if (!line) { rl.prompt(); return; }

    if (line.startsWith("/")) {
      const [cmd, ...rest] = line.split(/\s+/);
      const arg = rest.join(" ");
      const handled = await handleCommand(cmd, arg, agent, config);
      if (handled === "exit") { rl.close(); return; }
      rl.prompt();
      return;
    }

    rl.pause();
    try {
      await agent.send(line);
    } catch (err) {
      process.stdout.write(`${C.red}Error: ${err.message}${C.reset}\n`);
    }
    process.stdout.write("\n");
    rl.resume();
    rl.prompt();
  });

  rl.on("close", () => {
    process.stdout.write(`${C.dim}bye${C.reset}\n`);
    process.exit(0);
  });

  process.on("SIGINT", () => {
    process.stdout.write(`\n${C.dim}(Ctrl+C again or /exit to quit)${C.reset}\n`);
    rl.prompt();
  });
}

async function handleCommand(cmd, arg, agent, config) {
  switch (cmd) {
    case "/help":
      for (const [c, d] of Object.entries(COMMANDS)) {
        process.stdout.write(`  ${C.bold}${c.padEnd(10)}${C.reset} ${d}\n`);
      }
      return;
    case "/clear":
      agent.reset();
      process.stdout.write(`${C.dim}cleared${C.reset}\n`);
      return;
    case "/model":
      if (!arg) {
        process.stdout.write(`current: ${config.model}\n`);
        try {
          const list = await agent.client.listModels();
          process.stdout.write(`available:\n${list.map((m) => "  " + m).join("\n")}\n`);
        } catch (e) {
          process.stdout.write(`${C.red}Could not list models: ${e.message}${C.reset}\n`);
        }
      } else {
        agent.client.model = arg;
        config.model = arg;
        process.stdout.write(`${C.dim}model switched to ${arg}${C.reset}\n`);
      }
      return;
    case "/tools":
      for (const t of allTools) {
        process.stdout.write(`  ${C.bold}${t.name.padEnd(8)}${C.reset} ${t.description}\n`);
      }
      return;
    case "/cost":
      process.stdout.write(`turns: ${agent.usage.turns}  tool calls: ${agent.usage.toolCalls}\n`);
      return;
    case "/exit":
    case "/quit":
      return "exit";
    default:
      process.stdout.write(`${C.red}Unknown command: ${cmd}${C.reset} (try /help)\n`);
  }
}

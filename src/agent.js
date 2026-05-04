// Agent loop. Drives the model with tool-calling until it produces a final assistant message
// with no tool calls (or maxTurns is hit).

import { OllamaClient, toolsToOllama } from "./ollama.js";
import { allTools, toolsByName } from "./tools.js";
import { runHooks } from "./hooks.js";
import { Permissions } from "./permissions.js";
import { loadMemory } from "./memory.js";

const SYSTEM_PROMPT = `You are forge, a local coding assistant running on the user's machine via Ollama.

You have these tools: read, write, edit, glob, grep, shell, todo. Use them to inspect and modify files in the user's project. When a task requires multiple steps, plan with todo first.

Rules:
- Prefer editing existing files over writing whole new ones.
- Use 'edit' for partial changes, 'write' only for new files or full rewrites.
- Use 'shell' carefully — it modifies the user's system. Explain before destructive commands.
- Keep responses short. The user reads code, not prose.
- If something is unclear, ask. Don't guess paths or commands.`;

export class Agent {
  constructor({ config, cwd, onEvent }) {
    this.config = config;
    this.cwd = cwd;
    this.onEvent = onEvent || (() => {});
    this.client = new OllamaClient({
      host: config.ollamaHost,
      model: config.model,
      contextLength: config.contextLength,
      temperature: config.temperature,
    });
    this.permissions = new Permissions(config);
    this.messages = [];
    this.ctx = { cwd, config, todos: [] };
    this.usage = { turns: 0, toolCalls: 0 };
  }

  async init() {
    const memory = await loadMemory(this.cwd);
    const sys = memory ? `${SYSTEM_PROMPT}\n\n${memory}` : SYSTEM_PROMPT;
    this.messages.push({ role: "system", content: sys });
  }

  async send(userInput) {
    await runHooks(this.config.hooks, "userPromptSubmit", { input: userInput }, this.ctx);
    this.messages.push({ role: "user", content: userInput });

    const toolSpec = toolsToOllama(allTools);
    let turns = 0;

    while (turns < this.config.maxTurns) {
      turns++;
      this.usage.turns++;
      this.onEvent({ type: "turn_start", turn: turns });

      const reply = await this.client.chat({ messages: this.messages, tools: toolSpec });
      const msg = reply.message || {};
      this.messages.push({
        role: "assistant",
        content: msg.content || "",
        tool_calls: msg.tool_calls,
      });

      if (msg.content) this.onEvent({ type: "assistant_text", text: msg.content });

      const toolCalls = msg.tool_calls || [];
      if (!toolCalls.length) {
        await runHooks(this.config.hooks, "stop", { final: msg.content }, this.ctx);
        return msg.content || "";
      }

      for (const call of toolCalls) {
        const name = call.function?.name;
        const rawArgs = call.function?.arguments;
        let args;
        try {
          args = typeof rawArgs === "string" ? JSON.parse(rawArgs || "{}") : (rawArgs || {});
        } catch (e) {
          args = {};
        }
        const tool = toolsByName[name];
        this.usage.toolCalls++;
        this.onEvent({ type: "tool_call", name, args });

        let result;
        if (!tool) {
          result = `Error: unknown tool '${name}'`;
        } else {
          const pre = await runHooks(this.config.hooks, "preToolUse", { tool: name, args }, this.ctx);
          if (!pre.ok) {
            result = `Blocked by hook (${pre.blockedBy}): ${pre.output}`;
          } else {
            const perm = await this.permissions.check(name, args);
            if (!perm.allow) {
              result = `Permission denied: ${perm.reason || "user declined"}`;
            } else {
              try {
                result = await tool.execute(args, this.ctx);
              } catch (err) {
                result = `Error: ${err.message}`;
              }
            }
            await runHooks(this.config.hooks, "postToolUse", { tool: name, args, result }, this.ctx);
          }
        }

        this.onEvent({ type: "tool_result", name, result });
        this.messages.push({
          role: "tool",
          name,
          content: typeof result === "string" ? result : JSON.stringify(result),
        });
      }
    }

    const msg = `Stopped after ${this.config.maxTurns} turns. Increase maxTurns in settings.json or refine your request.`;
    this.onEvent({ type: "max_turns", message: msg });
    return msg;
  }

  reset() {
    const sys = this.messages[0];
    this.messages = sys ? [sys] : [];
    this.ctx.todos = [];
  }
}

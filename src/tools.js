// Tool implementations. Each tool is { name, description, parameters, execute(args, ctx) }.
// `parameters` is a JSON Schema (OpenAI function-calling shape — Ollama accepts this).
// `execute` returns a string. Errors are caught by the agent loop and reported to the model.

import { promises as fs } from "node:fs";
import { spawn } from "node:child_process";
import path from "node:path";
import { glob as globModule } from "node:fs/promises"; // node 22+ has fs.glob

const MAX_READ_BYTES = 256 * 1024; // 256KB cap to keep context reasonable
const MAX_GREP_MATCHES = 200;
const MAX_GLOB_RESULTS = 500;

function resolveSafe(cwd, p) {
  // Resolve relative to cwd, but allow absolute paths the user explicitly types.
  return path.isAbsolute(p) ? path.resolve(p) : path.resolve(cwd, p);
}

export const readTool = {
  name: "read",
  description: "Read the contents of a file. Returns text with line numbers prefixed (1: ...).",
  parameters: {
    type: "object",
    properties: {
      path: { type: "string", description: "File path (absolute or relative to cwd)" },
      offset: { type: "integer", description: "Line number to start from (1-based)", default: 1 },
      limit: { type: "integer", description: "Max lines to return", default: 2000 },
    },
    required: ["path"],
  },
  async execute({ path: p, offset = 1, limit = 2000 }, ctx) {
    const full = resolveSafe(ctx.cwd, p);
    const stat = await fs.stat(full);
    if (stat.size > MAX_READ_BYTES) {
      throw new Error(`File too large (${stat.size} bytes, max ${MAX_READ_BYTES}). Use grep or read with offset/limit.`);
    }
    const content = await fs.readFile(full, "utf8");
    const lines = content.split("\n");
    const start = Math.max(0, offset - 1);
    const slice = lines.slice(start, start + limit);
    return slice.map((l, i) => `${start + i + 1}: ${l}`).join("\n");
  },
};

export const writeTool = {
  name: "write",
  description: "Write text to a file. OVERWRITES if exists. Creates parent directories. Use 'edit' for partial changes.",
  parameters: {
    type: "object",
    properties: {
      path: { type: "string", description: "File path" },
      content: { type: "string", description: "Full file content" },
    },
    required: ["path", "content"],
  },
  async execute({ path: p, content }, ctx) {
    const full = resolveSafe(ctx.cwd, p);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, content, "utf8");
    return `Wrote ${full} (${content.length} chars)`;
  },
};

export const editTool = {
  name: "edit",
  description: "Replace exact string in a file. old_string must appear EXACTLY ONCE unless replace_all is true.",
  parameters: {
    type: "object",
    properties: {
      path: { type: "string" },
      old_string: { type: "string", description: "Exact text to find" },
      new_string: { type: "string", description: "Replacement text" },
      replace_all: { type: "boolean", default: false },
    },
    required: ["path", "old_string", "new_string"],
  },
  async execute({ path: p, old_string, new_string, replace_all = false }, ctx) {
    const full = resolveSafe(ctx.cwd, p);
    const content = await fs.readFile(full, "utf8");
    if (!content.includes(old_string)) {
      throw new Error(`old_string not found in ${full}`);
    }
    let updated;
    if (replace_all) {
      updated = content.split(old_string).join(new_string);
    } else {
      const first = content.indexOf(old_string);
      const last = content.lastIndexOf(old_string);
      if (first !== last) {
        throw new Error(`old_string appears ${content.split(old_string).length - 1} times. Use replace_all or add more context.`);
      }
      updated = content.slice(0, first) + new_string + content.slice(first + old_string.length);
    }
    await fs.writeFile(full, updated, "utf8");
    const count = replace_all ? content.split(old_string).length - 1 : 1;
    return `Edited ${full} (${count} replacement${count === 1 ? "" : "s"})`;
  },
};

export const globTool = {
  name: "glob",
  description: "Find files matching a glob pattern (e.g. '**/*.js'). Returns up to 500 paths sorted by name.",
  parameters: {
    type: "object",
    properties: {
      pattern: { type: "string", description: "Glob pattern" },
      cwd: { type: "string", description: "Search root (default: project cwd)" },
    },
    required: ["pattern"],
  },
  async execute({ pattern, cwd: searchCwd }, ctx) {
    const root = searchCwd ? resolveSafe(ctx.cwd, searchCwd) : ctx.cwd;
    const out = [];
    try {
      for await (const entry of globModule(pattern, { cwd: root })) {
        out.push(entry);
        if (out.length >= MAX_GLOB_RESULTS) break;
      }
    } catch (err) {
      throw new Error(`glob failed: ${err.message}`);
    }
    out.sort();
    if (!out.length) return `(no matches for ${pattern} in ${root})`;
    return out.join("\n");
  },
};

export const grepTool = {
  name: "grep",
  description: "Search file contents for a regex. Returns matching lines with file:line:match format.",
  parameters: {
    type: "object",
    properties: {
      pattern: { type: "string", description: "JavaScript regex pattern" },
      path: { type: "string", description: "File or directory to search (default: cwd)" },
      glob: { type: "string", description: "File glob to filter (e.g. '*.js')" },
      flags: { type: "string", description: "Regex flags (default 'i')", default: "i" },
    },
    required: ["pattern"],
  },
  async execute({ pattern, path: p, glob: filter, flags = "i" }, ctx) {
    const root = p ? resolveSafe(ctx.cwd, p) : ctx.cwd;
    const re = new RegExp(pattern, flags.includes("g") ? flags : flags + "g");
    const stat = await fs.stat(root).catch(() => null);
    if (!stat) throw new Error(`Path not found: ${root}`);

    const files = [];
    if (stat.isFile()) {
      files.push(root);
    } else {
      const pat = filter ? `**/${filter}` : "**/*";
      for await (const f of globModule(pat, { cwd: root })) {
        const full = path.join(root, f);
        const s = await fs.stat(full).catch(() => null);
        if (s?.isFile()) files.push(full);
        if (files.length > 5000) break;
      }
    }

    const matches = [];
    for (const f of files) {
      let content;
      try {
        const buf = await fs.readFile(f);
        if (buf.length > MAX_READ_BYTES) continue;
        // Skip likely-binary files
        if (buf.includes(0)) continue;
        content = buf.toString("utf8");
      } catch {
        continue;
      }
      const lines = content.split("\n");
      for (let i = 0; i < lines.length; i++) {
        re.lastIndex = 0;
        if (re.test(lines[i])) {
          matches.push(`${f}:${i + 1}:${lines[i].slice(0, 300)}`);
          if (matches.length >= MAX_GREP_MATCHES) break;
        }
      }
      if (matches.length >= MAX_GREP_MATCHES) break;
    }
    if (!matches.length) return `(no matches)`;
    return matches.join("\n");
  },
};

export const shellTool = {
  name: "shell",
  description: "Run a shell command. On Windows uses PowerShell. Returns stdout+stderr. Times out after 2 min.",
  parameters: {
    type: "object",
    properties: {
      command: { type: "string", description: "Command line to execute" },
      timeout_ms: { type: "integer", default: 120000 },
    },
    required: ["command"],
  },
  async execute({ command, timeout_ms = 120000 }, ctx) {
    const isWin = process.platform === "win32";
    const shell = ctx.config?.shell?.executable || (isWin ? "powershell" : "bash");
    const args = isWin && shell.toLowerCase().includes("powershell")
      ? ["-NoProfile", "-NonInteractive", "-Command", command]
      : ["-c", command];

    return await new Promise((resolve, reject) => {
      const child = spawn(shell, args, { cwd: ctx.cwd, windowsHide: true });
      let out = "";
      let err = "";
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        reject(new Error(`Command timed out after ${timeout_ms}ms`));
      }, timeout_ms);
      child.stdout.on("data", (d) => { out += d.toString(); });
      child.stderr.on("data", (d) => { err += d.toString(); });
      child.on("error", (e) => { clearTimeout(timer); reject(e); });
      child.on("close", (code) => {
        clearTimeout(timer);
        const combined = [
          out && `[stdout]\n${out}`,
          err && `[stderr]\n${err}`,
          `[exit] ${code}`,
        ].filter(Boolean).join("\n").slice(0, 50000);
        resolve(combined);
      });
    });
  },
};

export const todoTool = {
  name: "todo",
  description: "Manage a session task list. action='add'|'list'|'complete'|'clear'. Returns the updated list.",
  parameters: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["add", "list", "complete", "clear"] },
      task: { type: "string", description: "Task text (for add)" },
      id: { type: "integer", description: "Task id (for complete)" },
    },
    required: ["action"],
  },
  async execute({ action, task, id }, ctx) {
    ctx.todos ??= [];
    if (action === "add") {
      if (!task) throw new Error("task required");
      const newId = (ctx.todos.at(-1)?.id ?? 0) + 1;
      ctx.todos.push({ id: newId, task, done: false });
    } else if (action === "complete") {
      const t = ctx.todos.find((x) => x.id === id);
      if (!t) throw new Error(`No task #${id}`);
      t.done = true;
    } else if (action === "clear") {
      ctx.todos = [];
    } else if (action !== "list") {
      throw new Error(`Unknown action: ${action}`);
    }
    if (!ctx.todos.length) return "(no tasks)";
    return ctx.todos.map((t) => `${t.done ? "[x]" : "[ ]"} #${t.id} ${t.task}`).join("\n");
  },
};

export const allTools = [readTool, writeTool, editTool, globTool, grepTool, shellTool, todoTool];

export const toolsByName = Object.fromEntries(allTools.map((t) => [t.name, t]));

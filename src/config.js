// Config loader. Merges defaults <- ~/.forge/settings.json <- ./settings.json <- ./settings.local.json.

import { promises as fs } from "node:fs";
import path from "node:path";
import os from "node:os";

const DEFAULTS = {
  model: "qwen2.5-coder:7b",
  ollamaHost: "http://localhost:11434",
  contextLength: 32768,
  temperature: 0.2,
  maxTurns: 25,
  permissions: {
    autoAllow: ["read", "glob", "grep", "todo"],
    alwaysAsk: ["write", "edit", "shell"],
  },
  shell: {
    executable: process.platform === "win32" ? "powershell" : "bash",
    timeoutMs: 120000,
  },
  hooks: {
    preToolUse: [],
    postToolUse: [],
    userPromptSubmit: [],
    stop: [],
  },
};

async function readJson(file) {
  try {
    const txt = await fs.readFile(file, "utf8");
    return JSON.parse(txt);
  } catch (err) {
    if (err.code === "ENOENT") return null;
    throw new Error(`Failed to parse ${file}: ${err.message}`);
  }
}

function mergeDeep(base, override) {
  if (!override) return base;
  const out = { ...base };
  for (const [k, v] of Object.entries(override)) {
    if (v && typeof v === "object" && !Array.isArray(v) && typeof base[k] === "object") {
      out[k] = mergeDeep(base[k], v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export async function loadConfig(cwd) {
  const home = path.join(os.homedir(), ".forge", "settings.json");
  const proj = path.join(cwd, "settings.json");
  const local = path.join(cwd, "settings.local.json");

  let cfg = DEFAULTS;
  for (const file of [home, proj, local]) {
    const part = await readJson(file);
    if (part) cfg = mergeDeep(cfg, part);
  }
  return cfg;
}

export { DEFAULTS };

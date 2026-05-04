// FORGE.md memory loader. Looks in cwd, then walks up to home, plus ~/.forge/FORGE.md.

import { promises as fs } from "node:fs";
import path from "node:path";
import os from "node:os";

async function readIfExists(p) {
  try { return await fs.readFile(p, "utf8"); } catch { return null; }
}

export async function loadMemory(cwd) {
  const home = os.homedir();
  const candidates = [];

  // Walk up from cwd to home, collecting FORGE.md files (project hierarchy).
  let dir = path.resolve(cwd);
  while (true) {
    candidates.push(path.join(dir, "FORGE.md"));
    const parent = path.dirname(dir);
    if (parent === dir || dir === home) break;
    dir = parent;
  }
  // User-global memory.
  candidates.push(path.join(home, ".forge", "FORGE.md"));

  const seen = new Set();
  const blocks = [];
  for (const c of candidates) {
    if (seen.has(c)) continue;
    seen.add(c);
    const txt = await readIfExists(c);
    if (txt && txt.trim()) {
      blocks.push(`# Memory from ${c}\n${txt.trim()}`);
    }
  }
  return blocks.join("\n\n");
}

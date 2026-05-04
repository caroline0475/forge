import { test } from "node:test";
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import path from "node:path";
import os from "node:os";

import { loadMemory } from "../src/memory.js";

async function tmpdir() {
  return await fs.mkdtemp(path.join(os.tmpdir(), "forge-mem-"));
}

test("loadMemory returns empty string when no FORGE.md", async () => {
  const dir = await tmpdir();
  const out = await loadMemory(dir);
  assert.equal(out, "");
});

test("loadMemory reads FORGE.md from cwd", async () => {
  const dir = await tmpdir();
  await fs.writeFile(path.join(dir, "FORGE.md"), "use 4 spaces.");
  const out = await loadMemory(dir);
  assert.match(out, /use 4 spaces\./);
  assert.match(out, /Memory from /);
});

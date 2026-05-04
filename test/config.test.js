// Tests for config loader. Uses temp dirs to isolate from real settings.

import { test } from "node:test";
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import path from "node:path";
import os from "node:os";

import { loadConfig, DEFAULTS } from "../src/config.js";

async function tmpdir() {
  return await fs.mkdtemp(path.join(os.tmpdir(), "forge-cfg-"));
}

test("loadConfig returns defaults when no settings.json present", async () => {
  const dir = await tmpdir();
  const cfg = await loadConfig(dir);
  assert.equal(cfg.model, DEFAULTS.model);
  assert.equal(cfg.maxTurns, DEFAULTS.maxTurns);
});

test("loadConfig merges project settings.json over defaults", async () => {
  const dir = await tmpdir();
  await fs.writeFile(path.join(dir, "settings.json"), JSON.stringify({
    model: "qwen2.5-coder:1.5b",
    temperature: 0.0,
  }));
  const cfg = await loadConfig(dir);
  assert.equal(cfg.model, "qwen2.5-coder:1.5b");
  assert.equal(cfg.temperature, 0.0);
  assert.equal(cfg.maxTurns, DEFAULTS.maxTurns); // unchanged
});

test("loadConfig deep-merges nested permissions", async () => {
  const dir = await tmpdir();
  await fs.writeFile(path.join(dir, "settings.json"), JSON.stringify({
    permissions: { autoAllow: ["read", "write"] },
  }));
  const cfg = await loadConfig(dir);
  assert.deepEqual(cfg.permissions.autoAllow, ["read", "write"]);
  assert.deepEqual(cfg.permissions.alwaysAsk, DEFAULTS.permissions.alwaysAsk);
});

test("settings.local.json overrides settings.json", async () => {
  const dir = await tmpdir();
  await fs.writeFile(path.join(dir, "settings.json"), JSON.stringify({ model: "a" }));
  await fs.writeFile(path.join(dir, "settings.local.json"), JSON.stringify({ model: "b" }));
  const cfg = await loadConfig(dir);
  assert.equal(cfg.model, "b");
});

test("loadConfig throws on malformed json", async () => {
  const dir = await tmpdir();
  await fs.writeFile(path.join(dir, "settings.json"), "{not json");
  await assert.rejects(loadConfig(dir), /Failed to parse/);
});

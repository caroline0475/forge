// Tests for file/shell tools. Uses an isolated temp directory.

import { test } from "node:test";
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import path from "node:path";
import os from "node:os";

import {
  readTool, writeTool, editTool, globTool, grepTool, shellTool, todoTool, allTools,
} from "../src/tools.js";

async function tmpdir() {
  return await fs.mkdtemp(path.join(os.tmpdir(), "forge-test-"));
}

test("allTools exposes 7 tools with required fields", () => {
  assert.equal(allTools.length, 7);
  for (const t of allTools) {
    assert.ok(t.name, `missing name`);
    assert.ok(t.description, `${t.name}: missing description`);
    assert.ok(t.parameters, `${t.name}: missing parameters`);
    assert.equal(typeof t.execute, "function");
  }
});

test("write then read round-trips with line numbers", async () => {
  const dir = await tmpdir();
  const ctx = { cwd: dir };
  await writeTool.execute({ path: "hello.txt", content: "alpha\nbeta\ngamma" }, ctx);
  const out = await readTool.execute({ path: "hello.txt" }, ctx);
  assert.match(out, /1: alpha/);
  assert.match(out, /3: gamma/);
});

test("read with offset/limit slices the file", async () => {
  const dir = await tmpdir();
  const ctx = { cwd: dir };
  await writeTool.execute({ path: "a.txt", content: "a\nb\nc\nd\ne" }, ctx);
  const out = await readTool.execute({ path: "a.txt", offset: 2, limit: 2 }, ctx);
  assert.match(out, /2: b/);
  assert.match(out, /3: c/);
  assert.doesNotMatch(out, /1: a/);
  assert.doesNotMatch(out, /4: d/);
});

test("edit replaces a unique string", async () => {
  const dir = await tmpdir();
  const ctx = { cwd: dir };
  await writeTool.execute({ path: "f.txt", content: "the quick brown fox" }, ctx);
  await editTool.execute({ path: "f.txt", old_string: "brown", new_string: "red" }, ctx);
  const result = await fs.readFile(path.join(dir, "f.txt"), "utf8");
  assert.equal(result, "the quick red fox");
});

test("edit fails when old_string is not unique without replace_all", async () => {
  const dir = await tmpdir();
  const ctx = { cwd: dir };
  await writeTool.execute({ path: "f.txt", content: "x x x" }, ctx);
  await assert.rejects(
    editTool.execute({ path: "f.txt", old_string: "x", new_string: "y" }, ctx),
    /appears 3 times/
  );
});

test("edit with replace_all replaces every occurrence", async () => {
  const dir = await tmpdir();
  const ctx = { cwd: dir };
  await writeTool.execute({ path: "f.txt", content: "x x x" }, ctx);
  await editTool.execute({ path: "f.txt", old_string: "x", new_string: "y", replace_all: true }, ctx);
  const result = await fs.readFile(path.join(dir, "f.txt"), "utf8");
  assert.equal(result, "y y y");
});

test("edit fails when old_string is missing", async () => {
  const dir = await tmpdir();
  const ctx = { cwd: dir };
  await writeTool.execute({ path: "f.txt", content: "abc" }, ctx);
  await assert.rejects(
    editTool.execute({ path: "f.txt", old_string: "xyz", new_string: "qqq" }, ctx),
    /not found/
  );
});

test("glob finds files by pattern", async () => {
  const dir = await tmpdir();
  const ctx = { cwd: dir };
  await writeTool.execute({ path: "a.js", content: "1" }, ctx);
  await writeTool.execute({ path: "sub/b.js", content: "2" }, ctx);
  await writeTool.execute({ path: "sub/c.txt", content: "3" }, ctx);
  const out = await globTool.execute({ pattern: "**/*.js" }, ctx);
  assert.match(out, /a\.js/);
  assert.match(out, /b\.js/);
  assert.doesNotMatch(out, /c\.txt/);
});

test("grep finds matching lines with file:line:match", async () => {
  const dir = await tmpdir();
  const ctx = { cwd: dir };
  await writeTool.execute({ path: "a.txt", content: "hello\nworld\nhello again" }, ctx);
  const out = await grepTool.execute({ pattern: "hello" }, ctx);
  assert.match(out, /a\.txt:1:hello/);
  assert.match(out, /a\.txt:3:hello again/);
});

test("grep returns no-match marker when nothing found", async () => {
  const dir = await tmpdir();
  const ctx = { cwd: dir };
  await writeTool.execute({ path: "a.txt", content: "hello" }, ctx);
  const out = await grepTool.execute({ pattern: "zzz" }, ctx);
  assert.match(out, /no matches/);
});

test("todo add/list/complete/clear cycle", async () => {
  const ctx = { cwd: process.cwd(), todos: [] };
  await todoTool.execute({ action: "add", task: "first" }, ctx);
  await todoTool.execute({ action: "add", task: "second" }, ctx);
  let out = await todoTool.execute({ action: "list" }, ctx);
  assert.match(out, /\[ \] #1 first/);
  assert.match(out, /\[ \] #2 second/);
  await todoTool.execute({ action: "complete", id: 1 }, ctx);
  out = await todoTool.execute({ action: "list" }, ctx);
  assert.match(out, /\[x\] #1 first/);
  await todoTool.execute({ action: "clear" }, ctx);
  out = await todoTool.execute({ action: "list" }, ctx);
  assert.match(out, /no tasks/);
});

test("shell runs a basic command and returns output", async () => {
  const ctx = { cwd: process.cwd(), config: {} };
  const cmd = process.platform === "win32" ? "Write-Output hello" : "echo hello";
  const out = await shellTool.execute({ command: cmd }, ctx);
  assert.match(out, /hello/);
  assert.match(out, /\[exit\] 0/);
});

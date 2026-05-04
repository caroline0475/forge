// Agent loop test with a stubbed Ollama client.

import { test } from "node:test";
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import path from "node:path";
import os from "node:os";

import { Agent } from "../src/agent.js";
import { DEFAULTS } from "../src/config.js";

function stubChat(scriptedReplies) {
  let i = 0;
  return async () => {
    const reply = scriptedReplies[Math.min(i, scriptedReplies.length - 1)];
    i++;
    return reply;
  };
}

async function tmpdir() {
  return await fs.mkdtemp(path.join(os.tmpdir(), "forge-agent-"));
}

test("agent returns final text when model emits no tool calls", async () => {
  const dir = await tmpdir();
  const config = { ...DEFAULTS, model: "test", permissions: { autoAllow: ["read","glob","grep","todo","write","edit","shell"], alwaysAsk: [] }};
  const agent = new Agent({ config, cwd: dir });
  await agent.init();
  agent.client.chat = stubChat([
    { message: { content: "all done", tool_calls: [] } },
  ]);
  const final = await agent.send("hi");
  assert.equal(final, "all done");
  assert.equal(agent.usage.toolCalls, 0);
});

test("agent executes a tool call and feeds result back to model", async () => {
  const dir = await tmpdir();
  await fs.writeFile(path.join(dir, "data.txt"), "one\ntwo\nthree");

  const config = {
    ...DEFAULTS,
    model: "test",
    permissions: { autoAllow: ["read","glob","grep","todo","write","edit","shell"], alwaysAsk: [] },
  };
  const agent = new Agent({ config, cwd: dir });
  await agent.init();

  agent.client.chat = stubChat([
    {
      message: {
        content: "",
        tool_calls: [{ function: { name: "read", arguments: { path: "data.txt" } } }],
      },
    },
    { message: { content: "the file has 3 lines", tool_calls: [] } },
  ]);

  const final = await agent.send("read data.txt");
  assert.equal(final, "the file has 3 lines");
  assert.equal(agent.usage.toolCalls, 1);
  assert.equal(agent.usage.turns, 2);

  const toolMsg = agent.messages.find((m) => m.role === "tool");
  assert.ok(toolMsg, "expected a tool message in history");
  assert.match(toolMsg.content, /1: one/);
});

test("agent reports unknown tool gracefully", async () => {
  const config = {
    ...DEFAULTS,
    model: "test",
    permissions: { autoAllow: [], alwaysAsk: [] },
  };
  const agent = new Agent({ config, cwd: process.cwd() });
  await agent.init();
  agent.client.chat = stubChat([
    { message: { content: "", tool_calls: [{ function: { name: "nonexistent", arguments: {} } }] } },
    { message: { content: "ok", tool_calls: [] } },
  ]);
  await agent.send("test");
  const toolMsg = agent.messages.find((m) => m.role === "tool");
  assert.match(toolMsg.content, /unknown tool/);
});

test("agent stops after maxTurns", async () => {
  const config = {
    ...DEFAULTS,
    model: "test",
    maxTurns: 3,
    permissions: { autoAllow: ["read","glob","grep","todo","write","edit","shell"], alwaysAsk: [] },
  };
  const agent = new Agent({ config, cwd: process.cwd() });
  await agent.init();
  // Always returns a tool call → infinite loop without the cap.
  agent.client.chat = stubChat([
    { message: { content: "", tool_calls: [{ function: { name: "todo", arguments: { action: "list" } } }] } },
  ]);
  const final = await agent.send("loop");
  assert.match(final, /Stopped after 3 turns/);
  assert.equal(agent.usage.turns, 3);
});

test("agent.reset clears history but keeps system prompt", async () => {
  const config = { ...DEFAULTS, model: "test" };
  const agent = new Agent({ config, cwd: process.cwd() });
  await agent.init();
  agent.client.chat = stubChat([{ message: { content: "ok", tool_calls: [] } }]);
  await agent.send("hi");
  assert.ok(agent.messages.length >= 3);
  agent.reset();
  assert.equal(agent.messages.length, 1);
  assert.equal(agent.messages[0].role, "system");
});

// Hook runner. Each hook is { command: string, when?: string }.
// We pass event JSON via stdin and capture stdout. Non-zero exit blocks the action.

import { spawn } from "node:child_process";

export async function runHooks(hooks, event, payload, ctx) {
  const list = hooks?.[event] || [];
  if (!list.length) return { ok: true, output: "" };

  const isWin = process.platform === "win32";
  const shell = ctx.config?.shell?.executable || (isWin ? "powershell" : "bash");

  for (const hook of list) {
    const cmd = typeof hook === "string" ? hook : hook.command;
    if (!cmd) continue;
    const args = isWin && shell.toLowerCase().includes("powershell")
      ? ["-NoProfile", "-NonInteractive", "-Command", cmd]
      : ["-c", cmd];
    const result = await new Promise((resolve) => {
      const child = spawn(shell, args, { cwd: ctx.cwd, windowsHide: true });
      let out = "", err = "";
      child.stdout.on("data", (d) => { out += d.toString(); });
      child.stderr.on("data", (d) => { err += d.toString(); });
      child.on("error", () => resolve({ code: 1, out, err }));
      child.on("close", (code) => resolve({ code, out, err }));
      child.stdin.write(JSON.stringify({ event, ...payload }));
      child.stdin.end();
    });
    if (result.code !== 0) {
      return { ok: false, output: result.err || result.out, blockedBy: cmd };
    }
  }
  return { ok: true, output: "" };
}

// Permission gate. Asks the user via readline when a tool isn't auto-allowed.

import readline from "node:readline";

export class Permissions {
  constructor(config) {
    this.autoAllow = new Set(config.permissions?.autoAllow || []);
    this.alwaysAsk = new Set(config.permissions?.alwaysAsk || []);
    this.sessionAllow = new Set();
    this.deniedAll = false;
  }

  async check(toolName, args) {
    if (this.deniedAll) return { allow: false, reason: "session denied all" };
    if (this.sessionAllow.has(toolName)) return { allow: true };
    if (this.autoAllow.has(toolName) && !this.alwaysAsk.has(toolName)) return { allow: true };

    const preview = JSON.stringify(args, null, 2).slice(0, 500);
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const ask = (q) => new Promise((res) => rl.question(q, (a) => res(a.trim().toLowerCase())));

    process.stdout.write(`\n[permission] tool: ${toolName}\n${preview}\n`);
    const answer = await ask("Allow? (y/n/a=allow this tool for session/d=deny all): ");
    rl.close();

    if (answer === "a") {
      this.sessionAllow.add(toolName);
      return { allow: true };
    }
    if (answer === "d") {
      this.deniedAll = true;
      return { allow: false, reason: "user denied all" };
    }
    return { allow: answer === "y" || answer === "yes", reason: answer === "y" ? undefined : "user declined" };
  }
}

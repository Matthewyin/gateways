import { BaseRuntime } from "./base-runtime.js";

export class ClaudeCodeRuntime extends BaseRuntime {
  async run() {
    throw new Error("Claude Code runtime 尚未接入");
  }
}

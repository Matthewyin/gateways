import { HttpError } from "../shared/http.js";

export class AgentGateway {
  constructor({ runtimes }) {
    this.runtimes = runtimes || {};
  }

  async run(request) {
    const messages = Array.isArray(request.messages) ? request.messages : null;
    if (!messages) {
      throw new HttpError(400, "messages 必须是数组");
    }

    const runtimeName = request.runtime || "openai";
    const runtime = this.runtimes[runtimeName];
    if (!runtime) {
      throw new HttpError(400, `未知 runtime: ${runtimeName}`);
    }

    const result = await runtime.run({
      ...request,
      messages
    });

    return {
      id: `agent_run_${crypto.randomUUID()}`,
      object: "agent.run",
      status: "completed",
      runtime: runtimeName,
      output: result.output,
      usage: result.usage,
      selected: result.selected,
      raw: result.raw
    };
  }
}

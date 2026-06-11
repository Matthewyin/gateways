import { BaseRuntime } from "./base-runtime.js";

export class OpenAiRuntime extends BaseRuntime {
  constructor({ llmClient }) {
    super();
    this.llmClient = llmClient;
  }

  async run(request) {
    const sessionId = request.session_id || request.sessionId;
    if (request.model && sessionId) {
      await this.llmClient.selectModel(sessionId, request.model);
    }

    const llmResponse = await this.llmClient.chat({
      sessionId,
      messages: request.messages,
      model: sessionId ? undefined : request.model,
      timeout_ms: request.timeout_ms
    });

    return {
      object: "agent.run.result",
      runtime: "openai",
      output: llmResponse.choices?.[0]?.message?.content || "",
      usage: llmResponse.gateway?.usage,
      selected: llmResponse.gateway?.selected,
      raw: llmResponse
    };
  }
}

import test from "node:test";
import assert from "node:assert/strict";
import { OpenAiRuntime } from "../src/agent-runtime/openai-runtime.js";

test("OpenAI runtime 使用 LLM SDK 记录模型并完成对话", async () => {
  const calls = [];
  const runtime = new OpenAiRuntime({
    llmClient: {
      async selectModel(sessionId, model) {
        calls.push(["selectModel", sessionId, model]);
      },
      async chat(request) {
        calls.push(["chat", request]);
        return {
          choices: [{ message: { content: "成功" } }],
          gateway: {
            selected: { provider: "deepseek", model: "deepseek-v4-flash" },
            usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 }
          }
        };
      }
    }
  });

  const result = await runtime.run({
    session_id: "s1",
    model: "deepseek:deepseek-v4-flash",
    messages: [{ role: "user", content: "hi" }]
  });

  assert.deepEqual(calls[0], ["selectModel", "s1", "deepseek:deepseek-v4-flash"]);
  assert.equal(calls[1][0], "chat");
  assert.equal(calls[1][1].sessionId, "s1");
  assert.equal(result.output, "成功");
  assert.deepEqual(result.usage, { input_tokens: 1, output_tokens: 1, total_tokens: 2 });
});

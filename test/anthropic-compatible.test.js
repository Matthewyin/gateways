import test from "node:test";
import assert from "node:assert/strict";
import { LlmGateway } from "../src/services/llm-gateway.js";

test("Claude 兼容入口使用 provider 的 anthropicBaseUrl", async () => {
  const oldFetch = globalThis.fetch;
  const oldApiKey = process.env.TEST_API_KEY;
  process.env.TEST_API_KEY = "test-token";

  let capturedUrl;
  let capturedBody;
  globalThis.fetch = async (url, init) => {
    capturedUrl = url;
    capturedBody = JSON.parse(init.body);
    return {
      ok: true,
      async json() {
        return {
          id: "msg_test",
          type: "message",
          role: "assistant",
          content: [{ type: "text", text: "成功" }]
        };
      }
    };
  };

  try {
    const gateway = new LlmGateway({
      aliases: {
        test: ["provider:model-a"]
      },
      providers: {
        provider: {
          kind: "openai-compatible",
          baseUrl: "https://example.com/v1",
          anthropicBaseUrl: "https://example.com/anthropic",
          apiKeyEnv: "TEST_API_KEY"
        }
      }
    });

    const result = await gateway.createAnthropicMessage({
      model: "test",
      max_tokens: 16,
      messages: [{ role: "user", content: "hi" }]
    });

    assert.equal(capturedUrl, "https://example.com/anthropic/messages");
    assert.equal(capturedBody.model, "model-a");
    assert.equal(result.id, "msg_test");
  } finally {
    globalThis.fetch = oldFetch;
    if (oldApiKey === undefined) {
      delete process.env.TEST_API_KEY;
    } else {
      process.env.TEST_API_KEY = oldApiKey;
    }
  }
});

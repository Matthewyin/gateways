import test from "node:test";
import assert from "node:assert/strict";
import { LlmGatewayClient, LlmGatewayClientError } from "../src/sdk/llm-gateway-client.js";

test("LLM SDK 调用模型列表接口并携带统一 key", async () => {
  let captured;
  const client = new LlmGatewayClient({
    baseUrl: "http://gateway.local",
    apiKey: "gateway-key",
    fetchImpl: async (url, init) => {
      captured = { url, init };
      return jsonResponse({ provider: "deepseek", data: [{ id: "deepseek-v4-flash" }] });
    }
  });

  const result = await client.listModels("deepseek");

  assert.equal(captured.url, "http://gateway.local/v1/llm/models?provider=deepseek");
  assert.equal(captured.init.headers.authorization, "Bearer gateway-key");
  assert.equal(result.data[0].id, "deepseek-v4-flash");
});

test("LLM SDK 可以记录和读取 session 模型选择", async () => {
  const calls = [];
  const client = new LlmGatewayClient({
    baseUrl: "http://gateway.local/",
    apiKey: "gateway-key",
    fetchImpl: async (url, init) => {
      calls.push({ url, body: init.body ? JSON.parse(init.body) : null });
      if (init.method === "POST") {
        return jsonResponse({ object: "model.selection", session_id: "s1", model: "deepseek:deepseek-v4-pro" });
      }
      return jsonResponse({ object: "model.selection", session_id: "s1", model: "deepseek:deepseek-v4-pro" });
    }
  });

  await client.selectModel("s1", "deepseek:deepseek-v4-pro");
  const selection = await client.getSelection("s1");

  assert.equal(calls[0].url, "http://gateway.local/v1/llm/selections");
  assert.deepEqual(calls[0].body, { session_id: "s1", model: "deepseek:deepseek-v4-pro" });
  assert.equal(calls[1].url, "http://gateway.local/v1/llm/selections?session_id=s1");
  assert.equal(selection.model, "deepseek:deepseek-v4-pro");
});

test("LLM SDK chat 映射 sessionId 并返回 JSON", async () => {
  let body;
  const client = new LlmGatewayClient({
    baseUrl: "http://gateway.local",
    apiKey: "gateway-key",
    fetchImpl: async (_url, init) => {
      body = JSON.parse(init.body);
      return jsonResponse({
        choices: [{ message: { content: "成功" } }],
        gateway: { usage: { total_tokens: 3 } }
      });
    }
  });

  const result = await client.chat({
    sessionId: "s1",
    messages: [{ role: "user", content: "hi" }]
  });

  assert.equal(body.session_id, "s1");
  assert.equal(result.choices[0].message.content, "成功");
});

test("LLM SDK streamChat 返回响应流", async () => {
  const stream = new ReadableStream();
  const client = new LlmGatewayClient({
    baseUrl: "http://gateway.local",
    apiKey: "gateway-key",
    fetchImpl: async (_url, init) => {
      assert.equal(JSON.parse(init.body).stream, true);
      return { ok: true, body: stream };
    }
  });

  assert.equal(await client.streamChat({ messages: [] }), stream);
});

test("LLM SDK 将 Gateway 错误转成 SDK 错误", async () => {
  const client = new LlmGatewayClient({
    baseUrl: "http://gateway.local",
    apiKey: "gateway-key",
    fetchImpl: async () => jsonResponse({
      error: { code: "provider_timeout", message: "timeout" }
    }, 504)
  });

  await assert.rejects(
    () => client.chat({ messages: [] }),
    (error) => error instanceof LlmGatewayClientError && error.code === "provider_timeout"
  );
});

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return body;
    },
    async text() {
      return JSON.stringify(body);
    }
  };
}

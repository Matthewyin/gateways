import test from "node:test";
import assert from "node:assert/strict";
import { OpenAiCompatibleAdapter } from "../src/vendors/openai-compatible-adapter.js";

test("provider 可以使用环境变量里的 baseUrl 和默认模型", async () => {
  const oldFetch = globalThis.fetch;
  const oldBaseUrl = process.env.TEST_BASE_URL;
  const oldApiKey = process.env.TEST_API_KEY;
  const oldDefaultModel = process.env.TEST_DEFAULT_MODEL;

  process.env.TEST_BASE_URL = "http://127.0.0.1:3000/api/";
  process.env.TEST_API_KEY = "test-token";
  process.env.TEST_DEFAULT_MODEL = "local-model";

  let capturedUrl;
  let capturedBody;
  globalThis.fetch = async (url, init) => {
    capturedUrl = url;
    capturedBody = JSON.parse(init.body);
    return {
      ok: true,
      async json() {
        return { id: "ok" };
      }
    };
  };

  try {
    const adapter = new OpenAiCompatibleAdapter("test-provider", {
      baseUrlEnv: "TEST_BASE_URL",
      defaultBaseUrl: "http://127.0.0.1:3000/api",
      apiKeyEnv: "TEST_API_KEY",
      defaultModelEnv: "TEST_DEFAULT_MODEL"
    });

    const result = await adapter.createChatCompletion({
      model: "default",
      messages: [{ role: "user", content: "hi" }]
    });

    assert.equal(result.id, "ok");
    assert.equal(capturedUrl, "http://127.0.0.1:3000/api/chat/completions");
    assert.equal(capturedBody.model, "local-model");
  } finally {
    globalThis.fetch = oldFetch;
    restoreEnv("TEST_BASE_URL", oldBaseUrl);
    restoreEnv("TEST_API_KEY", oldApiKey);
    restoreEnv("TEST_DEFAULT_MODEL", oldDefaultModel);
  }
});

test("OpenAI-compatible provider 可以动态读取模型列表", async () => {
  const oldFetch = globalThis.fetch;
  const oldApiKey = process.env.TEST_PROVIDER_API_KEY;
  process.env.TEST_PROVIDER_API_KEY = "test-token";

  let capturedUrl;
  globalThis.fetch = async (url) => {
    capturedUrl = url;
    return {
      ok: true,
      async json() {
        return {
          object: "list",
          data: [
            { id: "model-a", object: "model", owned_by: "provider" },
            { id: "model-b" }
          ]
        };
      }
    };
  };

  try {
    const adapter = new OpenAiCompatibleAdapter("test-provider", {
      baseUrl: "https://example.com/v1/",
      apiKeyEnv: "TEST_PROVIDER_API_KEY"
    });

    const result = await adapter.listModels();

    assert.equal(capturedUrl, "https://example.com/v1/models");
    assert.deepEqual(result, {
      object: "list",
      provider: "test-provider",
      data: [
        { id: "model-a", object: "model", owned_by: "provider" },
        { id: "model-b", object: "model", owned_by: undefined }
      ]
    });
  } finally {
    globalThis.fetch = oldFetch;
    restoreEnv("TEST_PROVIDER_API_KEY", oldApiKey);
  }
});

test("OpenAI-compatible provider 支持无 API key 的本地服务", async () => {
  const oldFetch = globalThis.fetch;

  let capturedHeaders;
  globalThis.fetch = async (url, init) => {
    capturedHeaders = init.headers;
    return {
      ok: true,
      async json() {
        return {
          object: "list",
          data: [{ id: "local-model" }]
        };
      }
    };
  };

  try {
    const adapter = new OpenAiCompatibleAdapter("ollama", {
      baseUrl: "http://127.0.0.1:11434/v1"
    });

    const result = await adapter.listModels();

    assert.equal(capturedHeaders.authorization, undefined);
    assert.equal(result.data[0].id, "local-model");
  } finally {
    globalThis.fetch = oldFetch;
  }
});

test("OpenAI-compatible provider 透传 tool_calls", async () => {
  const oldFetch = globalThis.fetch;
  const oldApiKey = process.env.TEST_PROVIDER_API_KEY;
  process.env.TEST_PROVIDER_API_KEY = "test-token";

  globalThis.fetch = async () => ({
    ok: true,
    async json() {
      return {
        choices: [
          {
            message: {
              role: "assistant",
              tool_calls: [
                {
                  id: "call_1",
                  type: "function",
                  function: {
                    name: "lookup",
                    arguments: "{\"query\":\"hello\"}"
                  }
                }
              ]
            }
          }
        ]
      };
    }
  });

  try {
    const adapter = new OpenAiCompatibleAdapter("test-provider", {
      baseUrl: "https://example.com/v1",
      apiKeyEnv: "TEST_PROVIDER_API_KEY"
    });

    const result = await adapter.createChatCompletion({
      model: "model-a",
      messages: [{ role: "user", content: "hi" }],
      tools: [{ type: "function", function: { name: "lookup" } }]
    });

    assert.equal(result.choices[0].message.tool_calls[0].function.name, "lookup");
  } finally {
    globalThis.fetch = oldFetch;
    restoreEnv("TEST_PROVIDER_API_KEY", oldApiKey);
  }
});

test("OpenAI-compatible provider 在 stream=true 时返回响应流", async () => {
  const oldFetch = globalThis.fetch;
  const oldApiKey = process.env.TEST_PROVIDER_API_KEY;
  process.env.TEST_PROVIDER_API_KEY = "test-token";

  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode("data: ok\n\n"));
      controller.close();
    }
  });

  globalThis.fetch = async () => ({
    ok: true,
    body: stream
  });

  try {
    const adapter = new OpenAiCompatibleAdapter("test-provider", {
      baseUrl: "https://example.com/v1",
      apiKeyEnv: "TEST_PROVIDER_API_KEY"
    });

    const result = await adapter.createChatCompletion({
      model: "model-a",
      messages: [{ role: "user", content: "hi" }],
      stream: true
    });

    assert.equal(result, stream);
  } finally {
    globalThis.fetch = oldFetch;
    restoreEnv("TEST_PROVIDER_API_KEY", oldApiKey);
  }
});

function restoreEnv(key, value) {
  if (value === undefined) {
    delete process.env[key];
    return;
  }
  process.env[key] = value;
}

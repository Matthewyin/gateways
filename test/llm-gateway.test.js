import test from "node:test";
import assert from "node:assert/strict";
import { LlmGateway } from "../src/services/llm-gateway.js";
import { GatewayError } from "../src/shared/errors.js";

test("按别名解析候选模型", () => {
  const gateway = new LlmGateway({
    aliases: {
      smart: ["openai:gpt-test"]
    },
    providers: {}
  });

  assert.deepEqual(gateway.resolveCandidates("smart"), ["openai:gpt-test"]);
});

test("解析 provider:model 格式", () => {
  const gateway = new LlmGateway({ aliases: {}, providers: {} });

  assert.deepEqual(gateway.parseCandidate("openai:gpt-test"), {
    providerName: "openai",
    model: "gpt-test"
  });
});

test("记录会话的模型选择", () => {
  const gateway = new LlmGateway({
    aliases: {},
    providers: {
      deepseek: { kind: "openai-compatible" }
    }
  });

  const result = gateway.selectModel({
    sessionId: "session-1",
    model: "deepseek:deepseek-v4-pro"
  });

  assert.deepEqual(result, {
    object: "model.selection",
    session_id: "session-1",
    model: "deepseek:deepseek-v4-pro",
    provider: "deepseek",
    provider_model: "deepseek-v4-pro"
  });
  assert.equal(gateway.getSelectedModel("session-1"), "deepseek:deepseek-v4-pro");
});

test("请求未指定模型时使用会话记录的模型", async () => {
  const gateway = new TestGateway({
    aliases: {},
    providers: {
      deepseek: { kind: "openai-compatible" }
    }
  });
  gateway.selectModel({
    sessionId: "session-1",
    model: "deepseek:deepseek-v4-pro"
  });

  const result = await gateway.createChatCompletion({
    session_id: "session-1",
    messages: [{ role: "user", content: "hi" }]
  });

  assert.equal(result.model, "deepseek-v4-pro");
});

test("fallback 只在可重试错误时尝试下一个候选", async () => {
  const gateway = new TestGateway({
    aliases: {
      cheap: ["bad:model-a", "good:model-b"]
    },
    providers: {
      bad: { kind: "openai-compatible" },
      good: { kind: "openai-compatible" }
    }
  }, {
    bad: new GatewayError(502, "provider_unavailable", "bad failed"),
    good: { id: "ok", model: "model-b", usage: { total_tokens: 3 } }
  });

  const result = await gateway.createChatCompletion({
    model: "cheap",
    messages: [{ role: "user", content: "hi" }]
  });

  assert.equal(result.model, "model-b");
  assert.deepEqual(result.gateway.selected, {
    provider: "good",
    model: "model-b"
  });
});

test("fallback 遇到认证错误时直接失败", async () => {
  const gateway = new TestGateway({
    aliases: {
      cheap: ["bad:model-a", "good:model-b"]
    },
    providers: {
      bad: { kind: "openai-compatible" },
      good: { kind: "openai-compatible" }
    }
  }, {
    bad: new GatewayError(502, "provider_auth_failed", "bad auth failed"),
    good: { id: "ok", model: "model-b" }
  });

  await assert.rejects(
    () => gateway.createChatCompletion({
      model: "cheap",
      messages: [{ role: "user", content: "hi" }]
    }),
    /provider_auth_failed/
  );
});

test("归一化 OpenAI usage 字段", async () => {
  const gateway = new TestGateway({
    aliases: {},
    providers: {
      deepseek: { kind: "openai-compatible" }
    }
  }, {
    deepseek: {
      id: "ok",
      model: "deepseek-v4-flash",
      usage: {
        prompt_tokens: 2,
        completion_tokens: 3,
        total_tokens: 5
      }
    }
  });

  const result = await gateway.createChatCompletion({
    model: "deepseek:deepseek-v4-flash",
    messages: [{ role: "user", content: "hi" }]
  });

  assert.deepEqual(result.gateway.usage, {
    input_tokens: 2,
    output_tokens: 3,
    total_tokens: 5
  });
});

test("请求超时时返回 provider_timeout", async () => {
  const gateway = new TestGateway({
    aliases: {},
    defaultTimeoutMs: 1,
    providers: {
      slow: { kind: "openai-compatible" }
    }
  }, {
    slow: new Promise((resolve) => setTimeout(() => resolve({ id: "late" }), 20))
  });

  await assert.rejects(
    () => gateway.createChatCompletion({
      model: "slow:model-a",
      messages: [{ role: "user", content: "hi" }]
    }),
    /provider_timeout/
  );
});

class TestGateway extends LlmGateway {
  constructor(config, responses = {}) {
    super(config);
    this.responses = responses;
  }

  createAdapter(providerName) {
    const response = this.responses[providerName];
    return {
      createChatCompletion: async (request) => {
        if (response instanceof Error) {
          throw response;
        }
        if (response && typeof response.then === "function") {
          return await response;
        }
        return {
          ...response,
          model: response?.model || request.model
        };
      }
    };
  }
}

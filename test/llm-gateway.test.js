import test from "node:test";
import assert from "node:assert/strict";
import { LlmGateway } from "../src/services/llm-gateway.js";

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

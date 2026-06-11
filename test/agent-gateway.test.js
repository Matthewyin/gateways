import test from "node:test";
import assert from "node:assert/strict";
import { AgentGateway } from "../src/services/agent-gateway.js";

test("Agent Gateway 按 runtime 调用对应运行时", async () => {
  const calls = [];
  const gateway = new AgentGateway({
    runtimes: {
      openai: {
        async run(request) {
          calls.push(request);
          return {
            object: "agent.run.result",
            runtime: "openai",
            output: "成功",
            usage: { total_tokens: 2 }
          };
        }
      }
    }
  });

  const result = await gateway.run({
    session_id: "s1",
    runtime: "openai",
    messages: [{ role: "user", content: "hi" }]
  });

  assert.equal(calls[0].session_id, "s1");
  assert.equal(result.status, "completed");
  assert.equal(result.runtime, "openai");
  assert.equal(result.output, "成功");
});

test("Agent Gateway 拒绝未知 runtime", async () => {
  const gateway = new AgentGateway({ runtimes: {} });

  await assert.rejects(
    () => gateway.run({
      runtime: "missing",
      messages: [{ role: "user", content: "hi" }]
    }),
    /未知 runtime/
  );
});

import test from "node:test";
import assert from "node:assert/strict";
import { classifyProviderError } from "../src/shared/errors.js";

test("provider 错误分类", () => {
  assert.equal(classifyProviderError("invalid api key", 401), "provider_auth_failed");
  assert.equal(classifyProviderError("not found", 404), "provider_not_found");
  assert.equal(classifyProviderError("余额不足", 429), "provider_rate_limited");
  assert.equal(classifyProviderError("server error", 500), "provider_unavailable");
});

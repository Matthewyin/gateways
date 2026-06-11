import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { loadEnvFile } from "../src/shared/env.js";

test("加载本地 env 文件且不覆盖已有环境变量", async () => {
  const dir = await mkdtemp(join(tmpdir(), "agent-gateway-env-"));
  const path = join(dir, ".env");
  process.env.EXISTING_KEY = "old";
  delete process.env.NEW_KEY;

  await writeFile(path, "EXISTING_KEY=new\nNEW_KEY='value'\n");
  await loadEnvFile(path);

  assert.equal(process.env.EXISTING_KEY, "old");
  assert.equal(process.env.NEW_KEY, "value");
});

import { createServer } from "node:http";
import { OpenAiRuntime } from "./agent-runtime/openai-runtime.js";
import { ClaudeCodeRuntime } from "./agent-runtime/claude-code-runtime.js";
import { LlmGatewayClient } from "./sdk/llm-gateway-client.js";
import { AgentGateway } from "./services/agent-gateway.js";
import { loadEnvFile } from "./shared/env.js";
import { HttpError, readJsonBody, sendJson } from "./shared/http.js";

await loadEnvFile(".env");

const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.AGENT_GATEWAY_PORT || 31000);
const llmGatewayBaseUrl = process.env.LLM_GATEWAY_BASE_URL || "http://127.0.0.1:31001";
const gatewayApiKey = process.env.AGENT_GATEWAY_API_KEY;

const llmClient = new LlmGatewayClient({
  baseUrl: llmGatewayBaseUrl,
  apiKey: gatewayApiKey
});

const agentGateway = new AgentGateway({
  runtimes: {
    openai: new OpenAiRuntime({ llmClient }),
    claude: new ClaudeCodeRuntime()
  }
});

const server = createServer(async (req, res) => {
  try {
    await route(req, res);
  } catch (error) {
    const status = error instanceof HttpError ? error.status : error.status || 500;
    const message = error instanceof Error ? error.message : "未知错误";
    const code = error.code || "agent_gateway_error";
    sendJson(res, status, { error: { message, code } });
  }
});

async function route(req, res) {
  const url = new URL(req.url || "/", `http://${req.headers.host || `${host}:${port}`}`);

  if (req.method === "GET" && url.pathname === "/health") {
    return sendJson(res, 200, {
      ok: true,
      llm_gateway_base_url: llmGatewayBaseUrl
    });
  }

  if (url.pathname.startsWith("/v1/")) {
    requireApiKey(req);
  }

  if (req.method === "POST" && url.pathname === "/v1/agent/runs") {
    const body = await readJsonBody(req);
    return sendJson(res, 200, await agentGateway.run(body));
  }

  throw new HttpError(404, "接口不存在");
}

function requireApiKey(req) {
  if (!gatewayApiKey) {
    throw new HttpError(500, "缺少 AGENT_GATEWAY_API_KEY");
  }

  const auth = req.headers.authorization || "";
  const actual = auth.startsWith("Bearer ")
    ? auth.slice("Bearer ".length)
    : req.headers["x-api-key"] || "";
  if (actual !== gatewayApiKey) {
    throw new HttpError(401, "无效的 API key");
  }
}

server.listen(port, host, () => {
  console.log(`Agent Gateway listening on http://${host}:${port}`);
});

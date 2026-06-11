import { createServer } from "node:http";
import { AgentGateway } from "./services/agent-gateway.js";
import { LlmGateway } from "./services/llm-gateway.js";
import { McpGateway } from "./services/mcp-gateway.js";
import { SkillsGateway } from "./services/skills-gateway.js";
import { loadJsonConfig } from "./shared/config.js";
import { loadEnvFile } from "./shared/env.js";
import { GatewayError } from "./shared/errors.js";
import { HttpError, readJsonBody, sendJson } from "./shared/http.js";

await loadEnvFile(".env");

const providerConfig = await loadJsonConfig("config/providers.json");
const mcpConfig = await loadJsonConfig("config/mcp-servers.json");
const skillsConfig = await loadJsonConfig("config/skills.json");

const llmGateway = new LlmGateway(providerConfig);
const mcpGateway = new McpGateway(mcpConfig);
const skillsGateway = new SkillsGateway(skillsConfig);
const agentGateway = new AgentGateway({ llmGateway, mcpGateway, skillsGateway });

const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT || 8787);

const server = createServer(async (req, res) => {
  try {
    await route(req, res);
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    const message = error instanceof Error ? error.message : "未知错误";
    const code = error instanceof GatewayError ? error.code : "gateway_error";
    const details = error instanceof GatewayError ? error.details : undefined;
    sendJson(res, status, { error: { message, code, details } });
  }
});

async function route(req, res) {
  const url = new URL(req.url || "/", `http://${req.headers.host || `${host}:${port}`}`);

  if (req.method === "GET" && url.pathname === "/health") {
    return sendJson(res, 200, { ok: true });
  }

  if (url.pathname.startsWith("/v1/")) {
    requireApiKey(req);
  }

  if (req.method === "GET" && url.pathname === "/v1/models") {
    return sendJson(res, 200, llmGateway.listModels());
  }

  if (req.method === "GET" && url.pathname === "/v1/llm/models") {
    return sendJson(res, 200, await llmGateway.listProviderModels(url.searchParams.get("provider")));
  }

  if (req.method === "GET" && url.pathname === "/v1/llm/health") {
    return sendJson(res, 200, await llmGateway.checkHealth(url.searchParams.get("provider")));
  }

  if (req.method === "POST" && url.pathname === "/v1/llm/selections") {
    const body = await readJsonBody(req);
    return sendJson(res, 200, llmGateway.selectModel(body));
  }

  if (req.method === "GET" && url.pathname === "/v1/llm/selections") {
    const sessionId = url.searchParams.get("session_id") || url.searchParams.get("sessionId");
    return sendJson(res, 200, {
      object: "model.selection",
      session_id: sessionId,
      model: sessionId ? llmGateway.getSelectedModel(sessionId) || null : null
    });
  }

  if (req.method === "POST" && url.pathname === "/v1/chat/completions") {
    const body = await readJsonBody(req);
    const result = await llmGateway.createChatCompletion(body);
    if (body.stream === true) {
      return sendStream(res, result);
    }
    return sendJson(res, 200, result);
  }

  if (req.method === "POST" && url.pathname === "/anthropic/v1/messages") {
    requireApiKey(req);
    const body = await readJsonBody(req);
    return sendJson(res, 200, await llmGateway.createAnthropicMessage(body));
  }

  if (req.method === "POST" && url.pathname === "/v1/agent/runs") {
    const body = await readJsonBody(req);
    return sendJson(res, 200, await agentGateway.run(body));
  }

  if (req.method === "GET" && url.pathname === "/v1/mcp/tools") {
    return sendJson(res, 200, await mcpGateway.listTools());
  }

  if (req.method === "POST" && url.pathname === "/v1/mcp/call") {
    const body = await readJsonBody(req);
    return sendJson(res, 200, await mcpGateway.callTool(body));
  }

  if (req.method === "GET" && url.pathname === "/v1/skills") {
    return sendJson(res, 200, await skillsGateway.listSkills());
  }

  if (req.method === "POST" && url.pathname === "/v1/skills/resolve") {
    const body = await readJsonBody(req);
    return sendJson(res, 200, await skillsGateway.resolve(body));
  }

  throw new HttpError(404, "接口不存在");
}

function requireApiKey(req) {
  const expected = process.env.AGENT_GATEWAY_API_KEY;
  if (!expected) {
    throw new HttpError(500, "缺少 AGENT_GATEWAY_API_KEY");
  }

  const auth = req.headers.authorization || "";
  const actual = auth.startsWith("Bearer ")
    ? auth.slice("Bearer ".length)
    : req.headers["x-api-key"] || "";
  if (actual !== expected) {
    throw new HttpError(401, "无效的 API key");
  }
}

server.listen(port, host, () => {
  console.log(`Agent Gateway listening on http://${host}:${port}`);
});

function sendStream(res, stream) {
  res.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-cache",
    "connection": "keep-alive"
  });

  return stream.pipeTo(new WritableStream({
    write(chunk) {
      res.write(Buffer.from(chunk));
    },
    close() {
      res.end();
    },
    abort(error) {
      res.destroy(error);
    }
  }));
}

# Agent Gateway MVP

这是一个最小可运行的 Agent Gateway 骨架。

整体边界：

```text
Client
  -> Agent Gateway
      -> LLM Gateway
      -> MCP Server Gateway
      -> Skills Gateway
```

当前 MVP 的重点不是做完整 Agent，而是先把四层边界定住：

- `Agent Gateway`：编排请求，统一调用 LLM、MCP、Skills。
- `LLM Gateway`：统一模型调用、路由、失败切换和 OpenAI-compatible 返回。
- `MCP Server Gateway`：维护 MCP 工具注册表，后续接真实 MCP server。
- `Skills Gateway`：维护 skill 注册表，后续加载真实技能工作流。

## 启动

```bash
cp .env.example .env
node src/server.js
```

默认监听：

```text
http://127.0.0.1:8787
```

## 主要接口

```text
GET  /health
GET  /v1/models
GET  /v1/llm/models?provider=deepseek
GET  /v1/llm/health?provider=deepseek
GET  /v1/llm/selections?session_id=...
POST /v1/llm/selections
POST /v1/chat/completions
POST /anthropic/v1/messages
POST /v1/agent/runs
GET  /v1/mcp/tools
POST /v1/mcp/call
GET  /v1/skills
POST /v1/skills/resolve
```

## 配置

Provider 配置在 `config/providers.json`。

真实密钥只通过环境变量传入，例如：

```text
OPENAI_API_KEY=...
ANTHROPIC_API_KEY=...
XAI_API_KEY=...
DEEPSEEK_API_KEY=...
ZHIPU_API_KEY=...
MINIMAX_API_KEY=...
AGENT_GATEWAY_API_KEY=...
```

动态读取某个 provider 的可用模型：

```bash
curl -H "Authorization: Bearer $AGENT_GATEWAY_API_KEY" \
  "http://127.0.0.1:8787/v1/llm/models?provider=deepseek"
```

本地 Ollama 默认使用 OpenAI-compatible 地址：

```text
OLLAMA_BASE_URL=http://127.0.0.1:11434/v1
OLLAMA_DEFAULT_MODEL=你本地的模型名
```

可通过 LLM Gateway 读取本地模型：

```bash
curl -H "Authorization: Bearer $AGENT_GATEWAY_API_KEY" \
  "http://127.0.0.1:8787/v1/llm/models?provider=ollama"
```

Claude/Anthropic 兼容客户端使用：

```text
baseURL=http://127.0.0.1:8787/anthropic/v1
apiKey=$AGENT_GATEWAY_API_KEY
```

请求里的 `model` 仍然可以使用别名，例如 `deepseek`、`zhipu`，也可以使用精确模型名，例如 `deepseek:deepseek-v4-pro`。

`/v1/chat/completions` 支持：

- `stream: true` 的 SSE 流式透传
- `tools` / `tool_choice` 的工具调用透传
- `timeout_ms` 请求级超时
- `gateway.usage` 的 token 用量归一化
- `gateway.selected` 的实际 provider/model 记录
- provider 错误分类，包括认证失败、模型不存在、限流/余额不足和服务不可用

会话模型选择：

```bash
curl -X POST \
  -H "Authorization: Bearer $AGENT_GATEWAY_API_KEY" \
  -H "content-type: application/json" \
  "http://127.0.0.1:8787/v1/llm/selections" \
  -d '{"session_id":"demo","model":"deepseek:deepseek-v4-pro"}'
```

之后同一个 `session_id` 的请求可以不传 `model`，LLM Gateway 会使用已记录的模型。

## 下一步开发顺序

1. 完善 `Agent Gateway`：接入模型选择记录，维护会话状态和 tool loop。
2. 完善 `MCP Server Gateway`：接入 MCP client，支持 `list_tools` 和 `call_tool`。
3. 完善 `Skills Gateway`：从本地目录或远程注册表加载技能。
4. 生产化 `LLM Gateway`：增加日志、trace、限流、多 key 池和配置热加载。

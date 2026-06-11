# Gateway Agent MVP

这是一个最小可运行的 Gateway + Agent 骨架。

整体边界：

```text
Client
  -> Agent Gateway
      -> LLM Gateway SDK
          -> LLM Gateway
      -> MCP Server Gateway（预留）
      -> Skills Gateway（预留）
```

当前 MVP 的重点是先跑通 Agent + LLM：

- `Agent Gateway`：接收 Agent 请求，选择 runtime，通过 SDK 调用 LLM Gateway。
- `LLM Gateway`：统一模型调用、路由、失败切换和 OpenAI-compatible 返回。
- `MCP Server Gateway`：后续接入。
- `Skills Gateway`：后续接入。

## 启动

```bash
cp .env.example .env
npm run start:llm
npm run start:agent
```

默认监听：

```text
Agent Gateway: http://127.0.0.1:31000
LLM Gateway:   http://127.0.0.1:31001
```

## 主要接口

Agent Gateway:

```text
GET  /health
POST /v1/agent/runs
```

LLM Gateway:

```text
GET  /health
GET  /v1/models
GET  /v1/llm/models?provider=deepseek
GET  /v1/llm/health?provider=deepseek
GET  /v1/llm/selections?session_id=...
POST /v1/llm/selections
POST /v1/chat/completions
POST /anthropic/v1/messages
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

端口配置：

```text
AGENT_GATEWAY_PORT=31000
LLM_GATEWAY_PORT=31001
LLM_GATEWAY_BASE_URL=http://127.0.0.1:31001
```

调用 Agent Gateway：

```bash
curl -X POST \
  -H "Authorization: Bearer $AGENT_GATEWAY_API_KEY" \
  -H "content-type: application/json" \
  "http://127.0.0.1:31000/v1/agent/runs" \
  -d '{"session_id":"demo","runtime":"openai","model":"deepseek:deepseek-v4-flash","messages":[{"role":"user","content":"只回复两个字：成功"}]}'
```

动态读取某个 provider 的可用模型：

```bash
curl -H "Authorization: Bearer $AGENT_GATEWAY_API_KEY" \
  "http://127.0.0.1:31001/v1/llm/models?provider=deepseek"
```

本地 Ollama 默认使用 OpenAI-compatible 地址：

```text
OLLAMA_BASE_URL=http://127.0.0.1:11434/v1
OLLAMA_DEFAULT_MODEL=你本地的模型名
```

可通过 LLM Gateway 读取本地模型：

```bash
curl -H "Authorization: Bearer $AGENT_GATEWAY_API_KEY" \
  "http://127.0.0.1:31001/v1/llm/models?provider=ollama"
```

Claude/Anthropic 兼容客户端使用：

```text
baseURL=http://127.0.0.1:31001/anthropic/v1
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
  "http://127.0.0.1:31001/v1/llm/selections" \
  -d '{"session_id":"demo","model":"deepseek:deepseek-v4-pro"}'
```

之后同一个 `session_id` 的请求可以不传 `model`，LLM Gateway 会使用已记录的模型。

## 下一步开发顺序

1. 接入 OpenAI Agents SDK，替换当前轻量 `OpenAiRuntime`。
2. 补 Claude Code runtime，服务 coding-agent 场景。
3. 完善 `MCP Server Gateway`：接入 MCP client，支持 `list_tools` 和 `call_tool`。
4. 完善 `Skills Gateway`：从本地目录或远程注册表加载技能。

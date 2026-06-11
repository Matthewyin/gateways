import { HttpError } from "../shared/http.js";
import { providerError } from "../shared/errors.js";

export class AnthropicAdapter {
  constructor(providerName, provider) {
    this.providerName = providerName;
    this.provider = provider;
  }

  async createChatCompletion(request) {
    const apiKey = process.env[this.provider.apiKeyEnv];
    if (!apiKey) {
      throw new HttpError(502, `${this.providerName} 缺少环境变量 ${this.provider.apiKeyEnv}`);
    }

    const { system, messages } = splitSystemMessages(request.messages || []);
    const response = await fetch(`${this.provider.baseUrl}/messages`, {
      method: "POST",
      signal: request.signal,
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json"
      },
      body: JSON.stringify({
        model: request.model,
        max_tokens: request.max_tokens || 4096,
        system,
        messages,
        tools: mapTools(request.tools || []),
        temperature: request.temperature
      })
    });

    if (!response.ok) {
      throw providerError(this.providerName, "请求", await response.text(), response.status);
    }

    return toOpenAiCompatible(await response.json(), request.model);
  }

  async createMessage(request) {
    const apiKey = process.env[this.provider.apiKeyEnv];
    if (!apiKey) {
      throw new HttpError(502, `${this.providerName} 缺少环境变量 ${this.provider.apiKeyEnv}`);
    }

    const response = await fetch(`${this.provider.baseUrl}/messages`, {
      method: "POST",
      signal: request.signal,
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json"
      },
      body: JSON.stringify(request)
    });

    if (!response.ok) {
      throw providerError(this.providerName, "Claude 兼容请求", await response.text(), response.status);
    }

    const payload = await response.json();

    if (payload.error || payload.success === false) {
      throw providerError(this.providerName, "Claude 兼容请求", JSON.stringify(payload), 502);
    }

    return payload;
  }
}

function splitSystemMessages(messages) {
  const system = messages
    .filter((message) => message.role === "system")
    .map((message) => message.content)
    .join("\n\n");

  return {
    system,
    messages: messages
      .filter((message) => message.role !== "system")
      .map((message) => ({
        role: message.role === "assistant" ? "assistant" : "user",
        content: message.content || ""
      }))
  };
}

function mapTools(tools) {
  return tools
    .filter((tool) => tool.type === "function" && tool.function)
    .map((tool) => ({
      name: tool.function.name,
      description: tool.function.description || "",
      input_schema: tool.function.parameters || { type: "object", properties: {} }
    }));
}

function toOpenAiCompatible(response, model) {
  const toolCalls = [];
  const content = [];

  for (const item of response.content || []) {
    if (item.type === "text") {
      content.push(item.text);
    }
    if (item.type === "tool_use") {
      toolCalls.push({
        id: item.id,
        type: "function",
        function: {
          name: item.name,
          arguments: JSON.stringify(item.input || {})
        }
      });
    }
  }

  return {
    id: response.id,
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model,
    choices: [
      {
        index: 0,
        finish_reason: toolCalls.length > 0 ? "tool_calls" : "stop",
        message: {
          role: "assistant",
          content: content.join("\n"),
          tool_calls: toolCalls.length > 0 ? toolCalls : undefined
        }
      }
    ],
    usage: response.usage
  };
}

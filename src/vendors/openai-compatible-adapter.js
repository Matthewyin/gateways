import { HttpError } from "../shared/http.js";
import { providerError } from "../shared/errors.js";

export class OpenAiCompatibleAdapter {
  constructor(providerName, provider) {
    this.providerName = providerName;
    this.provider = provider;
  }

  async listModels() {
    const headers = this.createHeaders();

    const baseUrl = this.resolveBaseUrl();
    const response = await fetch(`${baseUrl}/models`, {
      method: "GET",
      headers
    });

    if (!response.ok) {
      throw providerError(this.providerName, "模型列表请求", await response.text(), response.status);
    }

    const payload = await response.json();
    return {
      object: "list",
      provider: this.providerName,
      data: normalizeModels(payload)
    };
  }

  async createChatCompletion(request) {
    const headers = this.createHeaders({ "content-type": "application/json" });

    const baseUrl = this.resolveBaseUrl();
    const model = this.resolveModel(request.model);
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers,
      signal: request.signal,
      body: JSON.stringify({
        model,
        messages: request.messages,
        tools: request.tools,
        tool_choice: request.tool_choice,
        stream: request.stream === true,
        temperature: request.temperature
      })
    });

    if (!response.ok) {
      throw providerError(this.providerName, "请求", await response.text(), response.status);
    }

    if (request.stream === true) {
      return response.body;
    }

    return await response.json();
  }

  createHeaders(extraHeaders = {}) {
    const headers = { ...extraHeaders };
    if (!this.provider.apiKeyEnv) {
      return headers;
    }

    const apiKey = process.env[this.provider.apiKeyEnv];
    if (!apiKey) {
      throw new HttpError(502, `${this.providerName} 缺少环境变量 ${this.provider.apiKeyEnv}`);
    }

    headers.authorization = `Bearer ${apiKey}`;
    return headers;
  }

  resolveBaseUrl() {
    const baseUrl = this.provider.baseUrlEnv
      ? process.env[this.provider.baseUrlEnv] || this.provider.defaultBaseUrl
      : this.provider.baseUrl;

    if (!baseUrl) {
      throw new HttpError(502, `${this.providerName} 缺少 baseUrl 配置`);
    }

    return baseUrl.replace(/\/$/, "");
  }

  resolveModel(model) {
    if (model !== "default") {
      return model;
    }

    const defaultModel = this.provider.defaultModelEnv
      ? process.env[this.provider.defaultModelEnv]
      : "";

    if (!defaultModel) {
      throw new HttpError(502, `${this.providerName} 使用 default 模型时必须配置 ${this.provider.defaultModelEnv}`);
    }

    return defaultModel;
  }
}

function normalizeModels(payload) {
  const data = Array.isArray(payload.data) ? payload.data : [];
  return data.map((model) => ({
    id: model.id || model.model || model.name,
    object: model.object || "model",
    owned_by: model.owned_by
  })).filter((model) => model.id);
}

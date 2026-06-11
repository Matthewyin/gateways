export class LlmGatewayClientError extends Error {
  constructor(message, { status, code, details } = {}) {
    super(message);
    this.name = "LlmGatewayClientError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export class LlmGatewayClient {
  constructor({ baseUrl, apiKey, fetchImpl = globalThis.fetch }) {
    if (!baseUrl) {
      throw new Error("baseUrl 不能为空");
    }
    if (!apiKey) {
      throw new Error("apiKey 不能为空");
    }
    if (!fetchImpl) {
      throw new Error("fetchImpl 不能为空");
    }

    this.baseUrl = baseUrl.replace(/\/$/, "");
    this.apiKey = apiKey;
    this.fetchImpl = fetchImpl;
  }

  async listProviders() {
    return await this.requestJson("GET", "/v1/models");
  }

  async listModels(provider) {
    return await this.requestJson("GET", `/v1/llm/models?provider=${encodeURIComponent(provider)}`);
  }

  async health(provider) {
    const query = provider ? `?provider=${encodeURIComponent(provider)}` : "";
    return await this.requestJson("GET", `/v1/llm/health${query}`);
  }

  async selectModel(sessionId, model) {
    return await this.requestJson("POST", "/v1/llm/selections", {
      session_id: sessionId,
      model
    });
  }

  async getSelection(sessionId) {
    return await this.requestJson("GET", `/v1/llm/selections?session_id=${encodeURIComponent(sessionId)}`);
  }

  async chat(request) {
    return await this.requestJson("POST", "/v1/chat/completions", normalizeChatRequest(request));
  }

  async streamChat(request) {
    const response = await this.request("POST", "/v1/chat/completions", {
      ...normalizeChatRequest(request),
      stream: true
    });
    return response.body;
  }

  async anthropicMessage(request) {
    return await this.requestJson("POST", "/anthropic/v1/messages", normalizeChatRequest(request), {
      "x-api-key": this.apiKey,
      "anthropic-version": "2023-06-01"
    });
  }

  async requestJson(method, path, body, extraHeaders = {}) {
    const response = await this.request(method, path, body, extraHeaders);
    return await response.json();
  }

  async request(method, path, body, extraHeaders = {}) {
    const headers = {
      authorization: `Bearer ${this.apiKey}`,
      ...extraHeaders
    };

    const init = { method, headers };
    if (body !== undefined) {
      headers["content-type"] = "application/json";
      init.body = JSON.stringify(body);
    }

    const response = await this.fetchImpl(`${this.baseUrl}${path}`, init);
    if (!response.ok) {
      throw await toClientError(response);
    }

    return response;
  }
}

function normalizeChatRequest(request = {}) {
  const normalized = { ...request };
  if (normalized.sessionId && !normalized.session_id) {
    normalized.session_id = normalized.sessionId;
    delete normalized.sessionId;
  }
  return normalized;
}

async function toClientError(response) {
  let payload;
  try {
    payload = await response.json();
  } catch {
    payload = { error: { message: await response.text() } };
  }

  const error = payload.error || {};
  return new LlmGatewayClientError(error.message || `LLM Gateway 请求失败: ${response.status}`, {
    status: response.status,
    code: error.code || "llm_gateway_error",
    details: error.details
  });
}

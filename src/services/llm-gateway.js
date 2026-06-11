import { AnthropicAdapter } from "../vendors/anthropic-adapter.js";
import { OpenAiCompatibleAdapter } from "../vendors/openai-compatible-adapter.js";
import { GatewayError } from "../shared/errors.js";
import { HttpError } from "../shared/http.js";

export class LlmGateway {
  constructor(config) {
    this.aliases = config.aliases || {};
    this.providers = config.providers || {};
    this.selections = new Map();
    this.defaultTimeoutMs = config.defaultTimeoutMs || 30000;
    this.retryErrorCodes = new Set(config.fallback?.retryErrorCodes || [
      "provider_rate_limited",
      "provider_timeout",
      "provider_unavailable"
    ]);
  }

  listModels() {
    return {
      object: "list",
      data: Object.entries(this.providers).map(([name, provider]) => ({
        id: name,
        object: "provider",
        supports_tools: Boolean(provider.supportsTools),
        supports_native_mcp: Boolean(provider.supportsNativeMcp)
      })),
      aliases: this.aliases
    };
  }

  selectModel(request) {
    const sessionId = request.sessionId || request.session_id;
    if (!sessionId) {
      throw new HttpError(400, "sessionId 不能为空");
    }
    if (!request.model) {
      throw new HttpError(400, "model 不能为空");
    }

    const [candidate] = this.resolveCandidates(request.model);
    const { providerName, model } = this.parseCandidate(candidate);
    if (!this.providers[providerName]) {
      throw new HttpError(400, `未知 provider: ${providerName}`);
    }

    const selected = `${providerName}:${model}`;
    this.selections.set(sessionId, selected);

    return {
      object: "model.selection",
      session_id: sessionId,
      model: selected,
      provider: providerName,
      provider_model: model
    };
  }

  getSelectedModel(sessionId) {
    return this.selections.get(sessionId);
  }

  async listProviderModels(providerName) {
    if (!providerName) {
      throw new HttpError(400, "provider 不能为空");
    }

    const provider = this.providers[providerName];
    if (!provider) {
      throw new HttpError(400, `未知 provider: ${providerName}`);
    }

    const adapter = this.createAdapter(providerName, provider);
    if (typeof adapter.listModels !== "function") {
      throw new HttpError(501, `${providerName} 暂不支持动态模型列表`);
    }

    return await adapter.listModels();
  }

  async checkHealth(providerName) {
    const names = providerName ? [providerName] : Object.keys(this.providers);
    const results = [];

    for (const name of names) {
      const startedAt = Date.now();
      try {
        await this.listProviderModels(name);
        results.push({
          provider: name,
          ok: true,
          latency_ms: Date.now() - startedAt
        });
      } catch (error) {
        results.push({
          provider: name,
          ok: false,
          latency_ms: Date.now() - startedAt,
          error: error instanceof Error ? error.message : String(error),
          code: error && error.code ? error.code : "gateway_error"
        });
      }
    }

    return {
      object: "health.check",
      data: results
    };
  }

  async createChatCompletion(request) {
    const requestModel = request.model || this.getSelectedModel(request.session_id || request.sessionId);
    const candidates = this.resolveCandidates(requestModel);
    const errors = [];

    for (let index = 0; index < candidates.length; index++) {
      const candidate = candidates[index];
      try {
        const { providerName, model } = this.parseCandidate(candidate);
        const provider = this.providers[providerName];
        if (!provider) {
          throw new HttpError(400, `未知 provider: ${providerName}`);
        }

        const adapter = this.createAdapter(providerName, provider);
        const response = await this.runWithTimeout(
          (signal) => adapter.createChatCompletion({ ...request, model, signal }),
          request.timeout_ms || provider.timeoutMs || this.defaultTimeoutMs
        );

        if (request.stream === true) {
          return response;
        }

        return this.attachGatewayMetadata(response, providerName, model);
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error));
        if (!this.shouldTryNextCandidate(error) || index === candidates.length - 1) {
          throw error;
        }
      }
    }

    throw new GatewayError(502, "provider_fallback_exhausted", `所有模型候选都失败: ${errors.join(" | ")}`);
  }

  async createAnthropicMessage(request) {
    const requestModel = request.model || this.getSelectedModel(request.session_id || request.sessionId);
    const candidates = this.resolveCandidates(requestModel);
    const errors = [];

    for (let index = 0; index < candidates.length; index++) {
      const candidate = candidates[index];
      try {
        const { providerName, model } = this.parseCandidate(candidate);
        const provider = this.providers[providerName];
        if (!provider) {
          throw new HttpError(400, `未知 provider: ${providerName}`);
        }

        const adapter = this.createAnthropicCompatibleAdapter(providerName, provider);
        return await this.runWithTimeout(
          (signal) => adapter.createMessage({ ...request, model, signal }),
          request.timeout_ms || provider.timeoutMs || this.defaultTimeoutMs
        );
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error));
        if (!this.shouldTryNextCandidate(error) || index === candidates.length - 1) {
          throw error;
        }
      }
    }

    throw new GatewayError(502, "provider_fallback_exhausted", `所有 Claude 兼容模型候选都失败: ${errors.join(" | ")}`);
  }

  resolveCandidates(model) {
    if (!model) {
      return this.aliases.smart || [];
    }
    if (this.aliases[model]) {
      return this.aliases[model];
    }
    return [model];
  }

  shouldTryNextCandidate(error) {
    return error instanceof GatewayError && this.retryErrorCodes.has(error.code);
  }

  async runWithTimeout(operation, timeoutMs) {
    const controller = new AbortController();
    let timeout;

    try {
      return await Promise.race([
        operation(controller.signal),
        new Promise((_, reject) => {
          timeout = setTimeout(() => {
            controller.abort();
            reject(new GatewayError(504, "provider_timeout", `provider 请求超时: ${timeoutMs}ms`));
          }, timeoutMs);
        })
      ]);
    } finally {
      clearTimeout(timeout);
    }
  }

  attachGatewayMetadata(response, providerName, model) {
    return {
      ...response,
      gateway: {
        selected: {
          provider: providerName,
          model
        },
        usage: normalizeUsage(response?.usage)
      }
    };
  }

  parseCandidate(candidate) {
    const index = candidate.indexOf(":");
    if (index === -1) {
      throw new HttpError(400, `模型必须使用 provider:model 格式: ${candidate}`);
    }

    return {
      providerName: candidate.slice(0, index),
      model: candidate.slice(index + 1)
    };
  }

  createAdapter(providerName, provider) {
    if (provider.kind === "openai-compatible") {
      return new OpenAiCompatibleAdapter(providerName, provider);
    }
    if (provider.kind === "anthropic") {
      return new AnthropicAdapter(providerName, provider);
    }
    throw new HttpError(400, `不支持的 provider 类型: ${provider.kind}`);
  }

  createAnthropicCompatibleAdapter(providerName, provider) {
    if (!provider.anthropicBaseUrl) {
      throw new HttpError(400, `${providerName} 未配置 Claude 兼容 base URL`);
    }

    return new AnthropicAdapter(providerName, {
      ...provider,
      baseUrl: provider.anthropicBaseUrl
    });
  }
}

function normalizeUsage(usage = {}) {
  const inputTokens = usage.prompt_tokens ?? usage.input_tokens ?? 0;
  const outputTokens = usage.completion_tokens ?? usage.output_tokens ?? 0;
  const totalTokens = usage.total_tokens ?? inputTokens + outputTokens;

  return {
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    total_tokens: totalTokens
  };
}

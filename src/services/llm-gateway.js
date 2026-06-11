import { AnthropicAdapter } from "../vendors/anthropic-adapter.js";
import { OpenAiCompatibleAdapter } from "../vendors/openai-compatible-adapter.js";
import { HttpError } from "../shared/http.js";

export class LlmGateway {
  constructor(config) {
    this.aliases = config.aliases || {};
    this.providers = config.providers || {};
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
    const candidates = this.resolveCandidates(request.model);
    const errors = [];

    for (const candidate of candidates) {
      try {
        const { providerName, model } = this.parseCandidate(candidate);
        const provider = this.providers[providerName];
        if (!provider) {
          throw new HttpError(400, `未知 provider: ${providerName}`);
        }

        const adapter = this.createAdapter(providerName, provider);
        return await adapter.createChatCompletion({ ...request, model });
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error));
      }
    }

    throw new HttpError(502, `所有模型候选都失败: ${errors.join(" | ")}`);
  }

  async createAnthropicMessage(request) {
    const candidates = this.resolveCandidates(request.model);
    const errors = [];

    for (const candidate of candidates) {
      try {
        const { providerName, model } = this.parseCandidate(candidate);
        const provider = this.providers[providerName];
        if (!provider) {
          throw new HttpError(400, `未知 provider: ${providerName}`);
        }

        const adapter = this.createAnthropicCompatibleAdapter(providerName, provider);
        return await adapter.createMessage({ ...request, model });
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error));
      }
    }

    throw new HttpError(502, `所有 Claude 兼容模型候选都失败: ${errors.join(" | ")}`);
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

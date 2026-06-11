import { HttpError } from "./http.js";

export class GatewayError extends HttpError {
  constructor(status, code, message, details) {
    super(status, `${code}: ${message}`);
    this.code = code;
    this.details = details;
  }
}

export function providerError(providerName, operation, responseText, status = 502) {
  const code = classifyProviderError(responseText, status);
  return new GatewayError(status, code, `${providerName} ${operation}失败`, {
    provider: providerName,
    status,
    response: responseText
  });
}

export function classifyProviderError(text, status) {
  const value = String(text || "").toLowerCase();

  if (status === 401 || status === 403 || value.includes("invalid api key") || value.includes("invalid authentication")) {
    return "provider_auth_failed";
  }
  if (status === 404 || value.includes("not_found") || value.includes("not found")) {
    return "provider_not_found";
  }
  if (status === 408 || value.includes("timeout")) {
    return "provider_timeout";
  }
  if (status === 429 || value.includes("rate limit") || value.includes("余额不足") || value.includes("insufficient")) {
    return "provider_rate_limited";
  }
  if (status >= 500) {
    return "provider_unavailable";
  }

  return "provider_error";
}

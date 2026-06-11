import { HttpError } from "../shared/http.js";

export class McpGateway {
  constructor(config) {
    this.servers = config.servers || [];
  }

  async listTools() {
    return {
      object: "list",
      tools: this.servers.flatMap((server) => server.tools || [])
    };
  }

  async callTool(request) {
    const name = request.name;
    if (!name) {
      throw new HttpError(400, "name 不能为空");
    }

    throw new HttpError(501, "MCP 工具执行尚未接入真实 MCP client");
  }
}

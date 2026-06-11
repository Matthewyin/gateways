import { HttpError } from "../shared/http.js";

export class AgentGateway {
  constructor({ llmGateway, mcpGateway, skillsGateway }) {
    this.llmGateway = llmGateway;
    this.mcpGateway = mcpGateway;
    this.skillsGateway = skillsGateway;
  }

  async run(request) {
    const messages = Array.isArray(request.messages) ? request.messages : null;
    if (!messages) {
      throw new HttpError(400, "messages 必须是数组");
    }

    const requestedTools = await this.mcpGateway.listTools();
    const resolvedSkills = await this.skillsGateway.resolve({
      input: request.input,
      messages,
      skillNames: request.skillNames || []
    });

    const systemMessages = resolvedSkills.instructions.length > 0
      ? [{ role: "system", content: resolvedSkills.instructions.join("\n\n") }]
      : [];

    const llmResponse = await this.llmGateway.createChatCompletion({
      model: request.model || "smart",
      messages: [...systemMessages, ...messages],
      tools: requestedTools.tools,
      tool_choice: request.tool_choice || "auto",
      stream: false
    });

    return {
      id: `agent_run_${crypto.randomUUID()}`,
      object: "agent.run",
      status: "completed",
      output: llmResponse,
      used: {
        model: request.model || "smart",
        skills: resolvedSkills.skills.map((skill) => skill.name),
        tools: requestedTools.tools.map((tool) => tool.function?.name || tool.name).filter(Boolean)
      }
    };
  }
}

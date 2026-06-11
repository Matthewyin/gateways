export class SkillsGateway {
  constructor(config) {
    this.skills = config.skills || [];
  }

  async listSkills() {
    return {
      object: "list",
      skills: this.skills.map(({ name, description }) => ({ name, description }))
    };
  }

  async resolve(request) {
    const requested = new Set(request.skillNames || []);
    const skills = this.skills.filter((skill) => requested.size === 0 || requested.has(skill.name));

    return {
      skills,
      instructions: skills.map((skill) => skill.instructions).filter(Boolean)
    };
  }
}

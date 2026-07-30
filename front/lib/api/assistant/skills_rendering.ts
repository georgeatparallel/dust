import {
  ENABLE_SKILL_TOOL_NAME,
  TOOL_NAME_SEPARATOR,
} from "@app/lib/actions/constants";
import { SKILL_MANAGEMENT_SERVER_NAME } from "@app/lib/actions/mcp_internal_actions/constants";
import type { SkillResource } from "@app/lib/resources/skill/skill_resource";
import { stripSkillTagPresentationAttributes } from "@app/lib/skills/format";
import { stripToolTagPresentationAttributes } from "@app/lib/tools/format";
import type { UserMessageTypeModel } from "@app/types/assistant/generation";

export type EnabledSkill = SkillResource;

function renderSkillMessage(
  text: string,
  name: "system" | "user"
): UserMessageTypeModel {
  return {
    role: "user",
    name,
    content: [{ type: "text", text }],
  };
}

function stripInstructionPresentationAttributes(content: string): string {
  return stripSkillTagPresentationAttributes(
    stripToolTagPresentationAttributes(content)
  );
}

export function getEnabledSkillInstructions(
  skill: Pick<SkillResource, "sId" | "name" | "instructions">
): string {
  const modelInstructions = stripInstructionPresentationAttributes(
    skill.instructions
  );

  return `<${skill.name}>\n${modelInstructions}\n</${skill.name}>`;
}

function renderAvailableSkillsUserMessage(
  skills: Pick<SkillResource, "name" | "agentFacingDescription">[],
  name: "system" | "user"
): UserMessageTypeModel | null {
  if (skills.length === 0) {
    return null;
  }

  const enableSkillToolName = `${SKILL_MANAGEMENT_SERVER_NAME}${TOOL_NAME_SEPARATOR}${ENABLE_SKILL_TOOL_NAME}`;
  const lines = skills.map(
    ({ name, agentFacingDescription }) =>
      `- **${name}**: ${agentFacingDescription.replaceAll("\n", "\n  ")}`
  );

  return renderSkillMessage(
    `<dust_system>\n` +
      `The following skills are available for use with the ${enableSkillToolName} tool:\n\n` +
      `${lines.join("\n")}\n` +
      `</dust_system>`,
    name
  );
}

export function renderEquippedSkillsUserMessage(
  equippedSkills: SkillResource[]
): UserMessageTypeModel | null {
  return renderAvailableSkillsUserMessage(equippedSkills, "system");
}

export function renderFavoriteSkillsUserMessage(
  favoriteSkills: SkillResource[]
): UserMessageTypeModel | null {
  // Only a leading name: "system" message receives the skills cache breakpoint.
  return renderAvailableSkillsUserMessage(favoriteSkills, "user");
}

export function renderEnabledSkillUserMessageFromInstructions({
  skill,
}: {
  skill: EnabledSkill;
}): UserMessageTypeModel {
  const skillInstructions = getEnabledSkillInstructions(skill);

  return renderSkillMessage(
    `<dust_system>\n${skillInstructions}\n</dust_system>`,
    "system"
  );
}

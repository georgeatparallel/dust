import { remoteMCPServerNameToSId } from "@app/lib/actions/mcp_helper";
import type { MCPServersUsage, MCPServerUsageType } from "@app/lib/api/mcp";
import type { Authenticator } from "@app/lib/auth";
import { GroupResource } from "@app/lib/resources/group_resource";
import { SkillResource } from "@app/lib/resources/skill/skill_resource";
import { getFrontReplicaDbConnection } from "@app/lib/resources/storage";
import type { UsedBySkillType } from "@app/types/assistant/skill_configuration";
import type { ModelId } from "@app/types/shared/model_id";
import { QueryTypes } from "sequelize";

// To use in case of heavy db load emergency with these usages queries.
// If it is a problem, let's add caching.
const DISABLE_QUERIES = false;

interface MCPServerIdentityRow {
  internalMCPServerId: string | null;
  remoteMCPServerId: ModelId | null;
}

interface MCPServerAgentUsageRow extends MCPServerIdentityRow {
  names: string[];
  sIds: string[];
  pictureUrls: string[];
}

/**
 * Returns the list of agent IDs visible to the current user (used for
 * non-admin visibility filtering).
 */
async function getVisibleAgentIds(auth: Authenticator): Promise<ModelId[]> {
  const groups = await GroupResource.findAgentIdsForGroups(
    auth,
    auth.groupModelIds()
  );
  return groups.map((g) => g.agentConfigurationId);
}

/**
 * Builds the visibility WHERE clause and query replacements depending on
 * whether the caller is an admin or a regular user.
 */
async function buildVisibilityFilter(auth: Authenticator): Promise<{
  clause: string;
  params: Record<string, unknown>;
}> {
  const workspaceId = auth.getNonNullableWorkspace().id;

  if (auth.isAdmin()) {
    return {
      clause: `ac."status" = 'active' AND ac."workspaceId" = :workspace_id`,
      params: { workspace_id: workspaceId },
    };
  }

  const agentIds = await getVisibleAgentIds(auth);

  return {
    clause: `ac."status" = 'active'
        AND ac."workspaceId" = :workspace_id
        AND (ac."scope" = 'visible' OR ac."id" IN (:agent_ids))`,
    params: {
      workspace_id: workspaceId,
      agent_ids: agentIds.length > 0 ? agentIds : [-1],
    },
  };
}

function getMCPServerId(
  row: MCPServerIdentityRow,
  workspaceId: ModelId
): string {
  if (row.internalMCPServerId) {
    return row.internalMCPServerId;
  }

  if (row.remoteMCPServerId) {
    return remoteMCPServerNameToSId({
      remoteMCPServerId: row.remoteMCPServerId,
      workspaceId,
    });
  }

  throw new Error("MCP server usage row has no server identifier");
}

async function fetchAgentsByMCPServer(
  auth: Authenticator
): Promise<Map<string, MCPServerUsageType["agents"]>> {
  const workspace = auth.getNonNullableWorkspace();
  const { clause, params } = await buildVisibilityFilter(auth);

  const rows =
    // biome-ignore lint/plugin/noRawSql: Read-only analytics query on replica.
    await getFrontReplicaDbConnection().query<MCPServerAgentUsageRow>(
      `
    SELECT
      msv."internalMCPServerId",
      msv."remoteMCPServerId",
      array_agg(ac."name" ORDER BY ac."name")       AS "names",
      array_agg(ac."sId" ORDER BY ac."name")         AS "sIds",
      array_agg(ac."pictureUrl" ORDER BY ac."name")  AS "pictureUrls"
    FROM agent_configurations ac
    INNER JOIN agent_mcp_server_configurations amsc
      ON amsc."agentConfigurationId" = ac."id"
    INNER JOIN mcp_server_views msv
      ON msv."id" = amsc."mcpServerViewId"
    WHERE ${clause}
    GROUP BY msv."internalMCPServerId", msv."remoteMCPServerId"
    `,
      { replacements: params, type: QueryTypes.SELECT }
    );

  return new Map(
    rows.map((row) => [
      getMCPServerId(row, workspace.id),
      row.sIds.map((sId, index) => ({
        sId,
        name: row.names[index],
        pictureUrl: row.pictureUrls[index],
      })),
    ])
  );
}

async function fetchSkillsByMCPServer(
  auth: Authenticator
): Promise<Map<string, UsedBySkillType[]>> {
  const skills = await SkillResource.listByWorkspace(auth, {
    status: "active",
    withInstructions: false,
    withTools: true,
    withFileAttachments: false,
  });

  const skillsByMCPServer = new Map<string, UsedBySkillType[]>();
  for (const skill of skills) {
    const usedBySkill: UsedBySkillType = {
      sId: skill.sId,
      name: skill.name,
      icon: skill.icon,
    };

    for (const mcpServerId of new Set(
      skill.mcpServerViews.map((view) => view.mcpServerId)
    )) {
      const usedBySkills = skillsByMCPServer.get(mcpServerId);
      if (usedBySkills) {
        usedBySkills.push(usedBySkill);
      } else {
        skillsByMCPServer.set(mcpServerId, [usedBySkill]);
      }
    }
  }

  for (const usedBySkills of skillsByMCPServer.values()) {
    usedBySkills.sort((a, b) => a.name.localeCompare(b.name));
  }

  return skillsByMCPServer;
}

export async function getMCPServersUsage(
  auth: Authenticator
): Promise<MCPServersUsage> {
  // Checking `auth.isUser()` is critical. Otherwise this endpoint could expose
  // workspace configuration without an authenticated workspace user.
  if (!auth.workspace() || !auth.isUser() || DISABLE_QUERIES) {
    return {};
  }

  // Skill dependencies are exposed by the admin Tools surface. Non-admin
  // callers retain the existing agent-only usage response.
  const skillsByMCPServerPromise = auth.isAdmin()
    ? fetchSkillsByMCPServer(auth)
    : Promise.resolve(new Map<string, UsedBySkillType[]>());
  const [agentsByMCPServer, skillsByMCPServer] = await Promise.all([
    fetchAgentsByMCPServer(auth),
    skillsByMCPServerPromise,
  ]);
  const mcpServerIds = new Set(agentsByMCPServer.keys());
  for (const mcpServerId of skillsByMCPServer.keys()) {
    mcpServerIds.add(mcpServerId);
  }

  const usageByMCPServer: MCPServersUsage = {};
  for (const mcpServerId of mcpServerIds) {
    const agents = agentsByMCPServer.get(mcpServerId) ?? [];
    const skills = skillsByMCPServer.get(mcpServerId) ?? [];
    usageByMCPServer[mcpServerId] = {
      count: agents.length + skills.length,
      agents,
      skills,
    };
  }

  return usageByMCPServer;
}

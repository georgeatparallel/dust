import { remoteMCPServerNameToSId } from "@app/lib/actions/mcp_helper";
import type { Authenticator } from "@app/lib/auth";
import { GroupResource } from "@app/lib/resources/group_resource";
import { SkillResource } from "@app/lib/resources/skill/skill_resource";
import { getFrontReplicaDbConnection } from "@app/lib/resources/storage";
import type { SkillUsageType } from "@app/types/assistant/skill_configuration";
import type { ModelId } from "@app/types/shared/model_id";
import { QueryTypes } from "sequelize";

// To use in case of heavy db load emergency with these usages queries
// If it is a problem, let's add caching
const DISABLE_QUERIES = false;

export type MCPServersUsage = Record<string, SkillUsageType>;

interface MCPServerIdentityRow {
  internalMCPServerId: string | null;
  remoteMCPServerId: ModelId | null;
}

interface MCPServerAgentUsageRow extends MCPServerIdentityRow {
  names: string[];
  sIds: string[];
  pictureUrls: string[];
}

interface MCPServerSkillUsageRow extends MCPServerIdentityRow {
  skillId: ModelId;
  skillName: string;
  skillIcon: string | null;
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

function getMCPServerUsageKey(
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

function rowToUsageEntry(
  row: MCPServerAgentUsageRow,
  workspaceId: ModelId
): { key: string; usage: SkillUsageType } {
  return {
    key: getMCPServerUsageKey(row, workspaceId),
    usage: {
      count: row.sIds.length,
      agents: row.sIds.map((sId, index) => ({
        sId,
        name: row.names[index],
        pictureUrl: row.pictureUrls[index],
      })),
      skills: [],
    },
  };
}

export async function getToolsUsage(
  auth: Authenticator
): Promise<MCPServersUsage> {
  const owner = auth.workspace();

  // This condition is critical it checks that we can identify the workspace and that the current
  // auth is a user for this workspace. Checking `auth.isUser()` is critical as it would otherwise
  // be possible to access data sources without being authenticated.
  if (!owner || !auth.isUser()) {
    return {};
  }

  if (DISABLE_QUERIES) {
    return {};
  }

  const replicaDb = getFrontReplicaDbConnection();

  const { clause, params } = await buildVisibilityFilter(auth);

  // biome-ignore lint/plugin/noRawSql: Read-only analytics query on replica.
  const agentRows = await replicaDb.query<MCPServerAgentUsageRow>(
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

  const result: MCPServersUsage = {};
  for (const row of agentRows) {
    const { key, usage } = rowToUsageEntry(row, owner.id);
    result[key] = usage;
  }

  if (!auth.isAdmin()) {
    return result;
  }

  // biome-ignore lint/plugin/noRawSql: Read-only analytics query on replica.
  const skillRows = await replicaDb.query<MCPServerSkillUsageRow>(
    `
    SELECT DISTINCT
      msv."internalMCPServerId",
      msv."remoteMCPServerId",
      sc."id" AS "skillId",
      sc."name" AS "skillName",
      sc."icon" AS "skillIcon"
    FROM skill_configurations sc
    INNER JOIN skill_mcp_server_configurations smsc
      ON smsc."skillConfigurationId" = sc."id"
    INNER JOIN mcp_server_views msv
      ON msv."id" = smsc."mcpServerViewId"
    WHERE sc."status" = 'active'
      AND sc."workspaceId" = :workspace_id
    ORDER BY sc."name", sc."id"
    `,
    {
      replacements: { workspace_id: owner.id },
      type: QueryTypes.SELECT,
    }
  );

  for (const row of skillRows) {
    const key = getMCPServerUsageKey(row, owner.id);
    const usage = result[key] ?? { count: 0, agents: [], skills: [] };
    result[key] = {
      ...usage,
      skills: [
        ...usage.skills,
        {
          sId: SkillResource.modelIdToSId({
            id: row.skillId,
            workspaceId: owner.id,
          }),
          name: row.skillName,
          icon: row.skillIcon,
        },
      ],
    };
  }

  return result;
}

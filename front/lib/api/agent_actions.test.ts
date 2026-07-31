import { getToolsUsage } from "@app/lib/api/agent_actions";
import { createResourceTest } from "@app/tests/utils/generic_resource_tests";
import { MCPServerViewFactory } from "@app/tests/utils/MCPServerViewFactory";
import { RemoteMCPServerFactory } from "@app/tests/utils/RemoteMCPServerFactory";
import { SkillFactory } from "@app/tests/utils/SkillFactory";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@app/lib/resources/storage", async () => {
  const actual = await vi.importActual<
    typeof import("@app/lib/resources/storage")
  >("@app/lib/resources/storage");

  return {
    ...actual,
    getFrontReplicaDbConnection: () => actual.frontSequelize,
  };
});

describe("getToolsUsage", () => {
  let testContext: Awaited<ReturnType<typeof createResourceTest>>;

  beforeEach(async () => {
    testContext = await createResourceTest({ role: "admin" });
  });

  it("includes active skills that use an MCP server", async () => {
    const server = await RemoteMCPServerFactory.create(testContext.workspace);
    const serverView = await MCPServerViewFactory.create(
      testContext.workspace,
      server.sId,
      testContext.globalSpace
    );
    const activeSkill = await SkillFactory.create(testContext.authenticator, {
      name: "Active skill",
      mcpServerViews: [serverView],
    });
    await SkillFactory.create(testContext.authenticator, {
      name: "Archived skill",
      status: "archived",
      mcpServerViews: [serverView],
    });

    const usage = await getToolsUsage(testContext.authenticator);

    expect(usage[server.sId]).toEqual({
      count: 0,
      agents: [],
      skills: [
        {
          sId: activeSkill.sId,
          name: activeSkill.name,
          icon: activeSkill.icon,
        },
      ],
    });
  });
});

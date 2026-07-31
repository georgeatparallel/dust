import { getMCPServersUsage } from "@app/lib/api/mcp/usage";
import { createResourceTest } from "@app/tests/utils/generic_resource_tests";
import { MCPServerViewFactory } from "@app/tests/utils/MCPServerViewFactory";
import { RemoteMCPServerFactory } from "@app/tests/utils/RemoteMCPServerFactory";
import { SkillFactory } from "@app/tests/utils/SkillFactory";
import { SpaceFactory } from "@app/tests/utils/SpaceFactory";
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

describe("getMCPServersUsage", () => {
  let testContext: Awaited<ReturnType<typeof createResourceTest>>;

  beforeEach(async () => {
    testContext = await createResourceTest({ role: "admin" });
  });

  it("includes each active skill once in its MCP server usage", async () => {
    const server = await RemoteMCPServerFactory.create(testContext.workspace);
    const firstView = await MCPServerViewFactory.create(
      testContext.workspace,
      server.sId,
      testContext.globalSpace
    );
    const regularSpace = await SpaceFactory.regular(testContext.workspace);
    const secondView = await MCPServerViewFactory.create(
      testContext.workspace,
      server.sId,
      regularSpace
    );
    const activeSkill = await SkillFactory.create(testContext.authenticator, {
      name: "Active skill",
      mcpServerViews: [firstView, secondView],
    });
    await SkillFactory.create(testContext.authenticator, {
      name: "Archived skill",
      status: "archived",
      mcpServerViews: [firstView],
    });

    const usage = await getMCPServersUsage(testContext.authenticator);

    expect(usage[server.sId]).toEqual({
      count: 1,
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

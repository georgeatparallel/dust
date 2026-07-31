import type { GetMCPServersUsageResponseBody } from "@app/lib/api/mcp";
import { getMCPServersUsage } from "@app/lib/api/mcp/usage";
import { workspaceApp } from "@front-api/middlewares/ctx";
import type { HandlerResult } from "@front-api/middlewares/utils";

// Mounted at /api/w/:wId/mcp/usage.
const app = workspaceApp();

/** @ignoreswagger */
app.get("/", async (ctx): HandlerResult<GetMCPServersUsageResponseBody> => {
  const auth = ctx.get("auth");
  const usage = await getMCPServersUsage(auth);
  return ctx.json({ usage });
});

export default app;

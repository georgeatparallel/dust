import { getAuditLogContext } from "@app/lib/api/audit/workos_audit";
import type { UpgradeRequestError } from "@app/lib/api/credits/upgrade_requests";
import {
  createUpgradeRequest,
  listPendingUpgradeRequests,
  listResolvedUpgradeRequests,
  resolveUpgradeRequest,
} from "@app/lib/api/credits/upgrade_requests";
import { upgradeRequestsToCsv } from "@app/lib/api/credits/upgrade_requests_export";
import type {
  GetUpgradeRequestsResponseBody,
  PatchUpgradeRequestResponseBody,
  PostUpgradeRequestResponseBody,
} from "@app/types/api/credits/upgrade_requests";
import type { APIErrorWithContentfulStatusCode } from "@app/types/error";
import {
  MAX_UPGRADE_REQUEST_REASON_LENGTH_CHARS,
  MEMBERSHIP_SEAT_TYPES,
} from "@app/types/memberships";
import { assertNever } from "@app/types/shared/utils/assert_never";
import { workspaceApp } from "@front-api/middlewares/ctx";
import { ensureIsManager } from "@front-api/middlewares/ensure_role";
import { apiError, type HandlerResult } from "@front-api/middlewares/utils";
import { validate } from "@front-api/middlewares/validator";
import { z } from "zod";

const ParamsSchema = z.object({
  requestId: z.string(),
});

const ResolveBodySchema = z.object({
  status: z.union([z.literal("approved"), z.literal("denied")]),
  // Set when the admin resolved the request via "Upgrade to max plan" —
  // snapshotted onto the request for the history view.
  grantedSeatType: z.enum(MEMBERSHIP_SEAT_TYPES).optional(),
});

// Omitted/"pending" preserves the existing behavior (the requests queue);
// "resolved" switches to the admin history view.
const ListUpgradeRequestsQuerySchema = z.object({
  status: z.union([z.literal("pending"), z.literal("resolved")]).optional(),
  // Omitted/"json" preserves the existing response body; "csv" streams a
  // downloadable file instead — used by the History tab's export button.
  format: z.union([z.literal("json"), z.literal("csv")]).optional(),
});

const CreateUpgradeRequestBodySchema = z.object({
  reason: z
    .string()
    .trim()
    .max(MAX_UPGRADE_REQUEST_REASON_LENGTH_CHARS)
    .optional(),
});

function upgradeRequestErrorToApiError(
  error: UpgradeRequestError
): APIErrorWithContentfulStatusCode {
  switch (error.type) {
    case "workspace_not_metronome_billed":
      return {
        status_code: 403,
        api_error: { type: "plan_limit_error", message: error.message },
      };
    case "upgrade_requests_disabled":
      return {
        status_code: 403,
        api_error: { type: "plan_limit_error", message: error.message },
      };
    case "user_not_found":
      return {
        status_code: 404,
        api_error: {
          type: "workspace_user_not_found",
          message: error.message,
        },
      };
    case "request_not_found":
      return {
        status_code: 404,
        api_error: { type: "invalid_request_error", message: error.message },
      };
    case "request_not_pending":
      return {
        status_code: 409,
        api_error: { type: "invalid_request_error", message: error.message },
      };
    default:
      assertNever(error.type);
  }
}

// Mounted at /api/w/:wId/credits/upgrade-requests.
const app = workspaceApp();

/** @ignoreswagger */
app.get(
  "/",
  ensureIsManager(),
  validate("query", ListUpgradeRequestsQuerySchema),
  async (ctx) => {
    const auth = ctx.get("auth");
    const { status, format } = ctx.req.valid("query");
    const requests =
      status === "resolved"
        ? await listResolvedUpgradeRequests(auth)
        : await listPendingUpgradeRequests(auth);

    if (format === "csv") {
      ctx.header("Content-Type", "text/csv");
      ctx.header(
        "Content-Disposition",
        `attachment; filename="dust_upgrade_requests${
          status === "resolved" ? "_history" : ""
        }.csv"`
      );
      return ctx.body(upgradeRequestsToCsv(requests));
    }

    const body: GetUpgradeRequestsResponseBody = { requests };
    return ctx.json(body);
  }
);

// Member-initiated: request an upgrade of the current user's spend limit.
/** @ignoreswagger */
app.post(
  "/",
  validate("json", CreateUpgradeRequestBodySchema),
  async (ctx): HandlerResult<PostUpgradeRequestResponseBody> => {
    const auth = ctx.get("auth");
    const { reason } = ctx.req.valid("json");
    const result = await createUpgradeRequest(auth, {
      reason: reason ?? null,
      auditContext: getAuditLogContext(auth),
    });
    if (result.isErr()) {
      return apiError(ctx, upgradeRequestErrorToApiError(result.error));
    }
    return ctx.json({ request: result.value });
  }
);

/** @ignoreswagger */
app.patch(
  "/:requestId",
  ensureIsManager(),
  validate("param", ParamsSchema),
  validate("json", ResolveBodySchema),
  async (ctx): HandlerResult<PatchUpgradeRequestResponseBody> => {
    const auth = ctx.get("auth");
    const { requestId } = ctx.req.valid("param");
    const { status, grantedSeatType } = ctx.req.valid("json");
    const result = await resolveUpgradeRequest(auth, {
      requestId,
      status,
      grantedSeatType,
      auditContext: getAuditLogContext(auth),
    });
    if (result.isErr()) {
      return apiError(ctx, upgradeRequestErrorToApiError(result.error));
    }
    return ctx.json({ request: result.value });
  }
);

export default app;

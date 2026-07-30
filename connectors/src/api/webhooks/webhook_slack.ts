import { isChannelCreatedEvent } from "@connectors/api/webhooks/slack/created_channel";
import type {
  SlackWebhookEvent,
  SlackWebhookReqBody,
  SlackWebhookResBody,
} from "@connectors/api/webhooks/slack/utils";
import { isSlackWebhookEventReqBody } from "@connectors/api/webhooks/slack/utils";
import { launchSlackWebhookEventWorkflow } from "@connectors/connectors/slack/temporal/client";
import type { SlackWebhookEventPayload } from "@connectors/connectors/slack/temporal/workflows";
import mainLogger from "@connectors/logger/logger";
import {
  apiError,
  statsDClient,
  withLogging,
} from "@connectors/logger/withlogging";
import type { Request, Response } from "express";

/**
 * Projects a raw Slack event onto what the workflow needs. `channel_created`
 * is the one event carrying the channel as an object rather than an id, so it
 * gets flattened here.
 */
export function toWebhookEventPayload(
  event: SlackWebhookEvent
): SlackWebhookEventPayload | null {
  if (event.type === "channel_created") {
    if (!isChannelCreatedEvent(event)) {
      return null;
    }

    return {
      type: event.type,
      channelId: event.channel.id,
      contextTeamId: event.channel.context_team_id,
    };
  }

  return {
    type: event.type ?? "",
    subtype: event.subtype,
    channelType: event.channel_type,
    channelId: event.channel,
    channelName: event.name,
    userId: event.user,
    ts: event.ts,
    threadTs: event.thread_ts,
    deletedTs: event.deleted_ts,
  };
}

/**
 * Slack webhook entry point. This handler runs at Slack webhook rate, so it
 * must never touch the database or the Slack API: it validates the shape of
 * the payload and starts one workflow per event, which does all the work.
 */
const _webhookSlackAPIHandler = async (
  req: Request<
    Record<string, string>,
    SlackWebhookResBody,
    SlackWebhookReqBody
  >,
  res: Response<SlackWebhookResBody>
) => {
  if (req.body.type === "url_verification" && req.body.challenge) {
    return res.status(200).send({
      challenge: req.body.challenge,
    });
  }

  if (req.body.type !== "event_callback") {
    return res.status(200).end();
  }

  if (!isSlackWebhookEventReqBody(req.body)) {
    return apiError(req, res, {
      api_error: {
        type: "invalid_request_error",
        message: "Missing required fields in request body",
      },
      status_code: 400,
    });
  }

  const { event, event_id: eventId, team_id: teamId } = req.body;
  if (!teamId) {
    return apiError(req, res, {
      api_error: {
        type: "invalid_request_error",
        message: "Missing team_id in request body",
      },
      status_code: 400,
    });
  }

  const logger = mainLogger.child({
    connectorType: "slack",
    slackTeamId: teamId,
  });

  const payload = toWebhookEventPayload(event);
  if (!payload) {
    logger.error({ eventType: event.type }, "Invalid channel object");
    return apiError(req, res, {
      api_error: {
        type: "unexpected_response_format",
        message: `Invalid channel object: ${event.channel}`,
      },
      status_code: 400,
    });
  }

  const launchRes = await launchSlackWebhookEventWorkflow(
    teamId,
    // Slack always sends an event id for event callbacks; the fallback only
    // keeps the workflow id unique if it ever stops.
    eventId ?? `${teamId}-${payload.type}-${payload.channelId}-${payload.ts}`,
    payload
  );
  if (launchRes.isErr()) {
    return apiError(req, res, {
      status_code: 500,
      api_error: {
        type: "internal_server_error",
        message: launchRes.error.message,
      },
    });
  }

  // Paired with slack_webhook.events_processed.count, emitted once the workflow
  // handles the event. Events queued but never processed mean the workflow is
  // wedged: nothing else notices, since we already answered 200 to Slack.
  statsDClient.increment("slack_webhook.events_queued.count", 1, [
    `event_type:${payload.type}`,
  ]);

  logger.info(
    {
      event: {
        type: payload.type,
        channelType: payload.channelType,
        channelId: payload.channelId,
      },
    },
    "Queued webhook event"
  );

  return res.status(200).end();
};

export const webhookSlackAPIHandler = withLogging(_webhookSlackAPIHandler);

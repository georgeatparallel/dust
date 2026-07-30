import type { SlackWebhookEvent } from "@connectors/api/webhooks/slack/utils";
import { toWebhookEventPayload } from "@connectors/api/webhooks/webhook_slack";
import { describe, expect, it } from "vitest";

describe("toWebhookEventPayload", () => {
  it("carries the fields the handlers read, and nothing else", () => {
    const event: SlackWebhookEvent = {
      type: "message",
      channel_type: "channel",
      channel: "C1",
      user: "U1",
      ts: "1704888000.1",
      thread_ts: "1704887000.1",
      text: "secret message body",
      attachments: [{ text: "forwarded body" }],
    };

    expect(toWebhookEventPayload(event)).toEqual({
      type: "message",
      subtype: undefined,
      channelType: "channel",
      channelId: "C1",
      channelName: undefined,
      contextTeamId: undefined,
      userId: "U1",
      ts: "1704888000.1",
      threadTs: "1704887000.1",
      deletedTs: undefined,
    });
  });

  it("carries the new name of a renamed channel", () => {
    const payload = toWebhookEventPayload({
      type: "message",
      subtype: "channel_name",
      channel_type: "channel",
      channel: "C1",
      old_name: "before",
      name: "after",
      text: "",
    });

    expect(payload).toMatchObject({
      subtype: "channel_name",
      channelId: "C1",
      channelName: "after",
    });
  });

  it("carries the timestamp of a deleted message", () => {
    const payload = toWebhookEventPayload({
      type: "message",
      subtype: "message_deleted",
      channel_type: "channel",
      channel: "C1",
      deleted_ts: "1704888000.1",
      text: "",
    });

    expect(payload).toMatchObject({
      subtype: "message_deleted",
      deletedTs: "1704888000.1",
    });
  });

  it("flattens the channel object of a channel_created event", () => {
    const payload = toWebhookEventPayload({
      type: "channel_created",
      channel: {
        id: "C1",
        name: "new-channel",
        context_team_id: "T2",
        created: 1704888000,
        creator: "U1",
      },
      text: "",
      // `channel_created` is the one event whose channel is an object.
    } as unknown as SlackWebhookEvent);

    expect(payload).toEqual({
      type: "channel_created",
      channelId: "C1",
      contextTeamId: "T2",
    });
  });

  it("rejects a channel_created event with an unusable channel", () => {
    expect(
      toWebhookEventPayload({
        type: "channel_created",
        channel: "C1",
        text: "",
      })
    ).toBeNull();
  });
});

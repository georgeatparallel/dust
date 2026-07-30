import {
  parseStdoutResultEnvelope,
  supportsStdoutResultDelivery,
} from "@app/lib/api/sandbox_functions/result_delivery";
import { describe, expect, it } from "vitest";

describe("supportsStdoutResultDelivery", () => {
  it("accepts the first capable dust-base tag", () => {
    expect(supportsStdoutResultDelivery("dust-base", "0.8.62")).toBe(true);
  });

  it("rejects older tags, other images, and null versions", () => {
    expect(supportsStdoutResultDelivery("dust-base", "0.8.61")).toBe(false);
    expect(supportsStdoutResultDelivery("dust-base", null)).toBe(false);
    expect(supportsStdoutResultDelivery("other", "0.8.62")).toBe(false);
  });
});

describe("parseStdoutResultEnvelope", () => {
  it("parses the last non-empty stdout line as a v3 envelope", () => {
    expect(
      parseStdoutResultEnvelope(
        "noise\n" +
          JSON.stringify({
            protocolVersion: 3,
            delivery: "stdout",
            outcome: { ok: true, output: { hello: "world" } },
          }) +
          "\n"
      )
    ).toEqual({
      ok: true,
      output: { hello: "world" },
    });
  });

  it("preserves runner ok:false codes", () => {
    expect(
      parseStdoutResultEnvelope(
        JSON.stringify({
          protocolVersion: 3,
          delivery: "stdout",
          outcome: {
            ok: false,
            error: { code: "threw", message: "boom" },
          },
        })
      )
    ).toEqual({
      ok: false,
      error: { code: "threw", message: "boom" },
    });
  });

  it("returns invocation_failed for empty or non-JSON stdout", () => {
    expect(parseStdoutResultEnvelope("")).toMatchObject({
      ok: false,
      error: { code: "invocation_failed" },
    });
    expect(parseStdoutResultEnvelope("not-json")).toMatchObject({
      ok: false,
      error: { code: "invocation_failed" },
    });
  });
});

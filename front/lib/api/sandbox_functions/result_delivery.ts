import {
  type NormalizedSandboxFunctionOutcome,
  normalizeSandboxFunctionResult,
} from "@app/lib/api/sandbox_functions/result_envelope";

// Append-only set of dust-base tags that ship a dsbx capable of
// `--result-delivery stdout`. Do not reference DUST_BASE_IMAGE_VERSION here:
// that constant moves with every bake, while older capable tags stay capable.
const STDOUT_RESULT_CAPABLE_DUST_BASE_TAGS = new Set<string>(["0.8.62"]);

/**
 * Whether the persisted sandbox image tuple can accept `--result-delivery stdout`.
 * Gate on the sandbox row's baseImage/version, never the live registry constant.
 */
export function supportsStdoutResultDelivery(
  baseImage: string | null | undefined,
  version: string | null | undefined
): boolean {
  if (baseImage !== "dust-base" || version == null || version.length === 0) {
    return false;
  }
  return STDOUT_RESULT_CAPABLE_DUST_BASE_TAGS.has(version);
}

/**
 * Parse a protocol v3 (or legacy) result envelope from dsbx stdout.
 * Uses the last non-empty line, matching other dsbx stdout parsers.
 * Never throws: malformed output becomes an invocation_failed outcome.
 */
export function parseStdoutResultEnvelope(
  stdout: string
): NormalizedSandboxFunctionOutcome {
  const lastLine =
    stdout
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .at(-1) ?? "";

  if (lastLine.length === 0) {
    return {
      ok: false,
      error: {
        code: "invocation_failed",
        message: "Pod function produced no stdout result envelope.",
      },
    };
  }

  let json: unknown;
  try {
    json = JSON.parse(lastLine);
  } catch {
    return {
      ok: false,
      error: {
        code: "invocation_failed",
        message: "Pod function stdout was not valid JSON.",
      },
    };
  }

  return normalizeSandboxFunctionResult(json);
}

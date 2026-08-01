import { fireworksConfigSchema } from "@app/lib/model_constructors/providers/fireworks/inputConfig";
import { DEEPSEEK_V4_FLASH_0731 } from "@app/lib/model_constructors/types/models";
import { z } from "zod";

// Real model spec, verified 2026-08-01 against
// https://fireworks.ai/models/deepseek-ai/deepseek-v4-flash-0731 (1040k
// context) and https://api-docs.deepseek.com/quick_start/pricing (384k max
// output). The Dust product caps (1M context, 64k output) live in the llms
// layer.
const CONTEXT_SIZE = 1_040_000;
const MAX_OUTPUT_TOKENS = 384_000;
const DEFAULT_REASONING_EFFORT = "high";

// DeepSeek documents exactly low/high/max for V4 Flash, plus thinking disabled
// (`thinking: {type: "disabled"}`), with `high` as the model default:
// https://api-docs.deepseek.com/guides/thinking_mode/
// Unlike V4 Pro — where `low` is silently mapped onto `high` — Flash's mapping
// table maps each of low/high/max onto itself, so all three are real states
// here. Our `maximal` is DeepSeek's `max`.
//
// Confirmed live through Fireworks on 2026-08-01 with a widened schema:
// none/low/high/max all stream successfully at every temperature, and the
// gateway rejects only `minimal` (400: "Input should be 'low', 'medium',
// 'high', 'xhigh', 'max', 'none' or 'adaptive'"). `medium` and `xhigh` do go
// through — the Fireworks gateway validates `reasoning_effort` generically for
// every model it serves (see `reasoning_efforts.ts`) — but DeepSeek does not
// define them for V4 Flash, so excluding them is a policy choice, not a
// provider constraint: we follow the model author's documented set. Dust's
// legacy low/medium/high ladder is folded onto low/high/max by the
// `mapReasoningEffortToLowHighMax` config parser in the llms layer.
const configSchema = fireworksConfigSchema.extend({
  reasoning: z
    .object({ effort: z.enum(["none", "low", "high", "maximal"]) })
    .default({ effort: DEFAULT_REASONING_EFFORT }),
});

export function WithDeepSeekDeepSeekV4Flash0731Config<
  TBase extends abstract new (
    ...args: any[]
  ) => object,
>(Base: TBase) {
  abstract class DeepSeekDeepSeekV4Flash0731 extends Base {
    static readonly model = DEEPSEEK_V4_FLASH_0731;

    static readonly configSchema = configSchema;

    // Typed as `number` (not the literal) so the Dust layer can cap it.
    static readonly contextSize: number = CONTEXT_SIZE;
    // Typed as `number` (not the literal) so the Dust layer can cap it.
    static readonly maxOutputTokens: number = MAX_OUTPUT_TOKENS;
  }

  return DeepSeekDeepSeekV4Flash0731;
}

import { mapReasoningEffortToLowHighMax } from "@app/lib/llms/stream/types/configuration";
import { FIREWORKS_DEEPSEEK_V4_FLASH_0731_MODEL_CONFIG } from "@app/types/assistant/models/fireworks";

export function WithDustDeepSeekDeepSeekV4Flash0731Config<
  TBase extends abstract new (
    ...args: any[]
  ) => object,
>(Base: TBase) {
  abstract class DustDeepSeekDeepSeekV4Flash0731 extends Base {
    static readonly displayName = "DeepSeek V4 Flash (Fireworks)";
    static readonly description =
      "DeepSeek's V4 Flash Mixture-of-Experts model (284B total / 13B active) tuned for fast, cost-efficient reasoning, coding and agentic work, with 1M context (served via Fireworks).";
    // Dust caps usable context at 1M; the model itself supports 1040k.
    static readonly contextSize = 1_000_000;
    // Dust caps output at 64k; DeepSeek allows up to 384k.
    static readonly maxOutputTokens = 64_000;
    static readonly byok = false;

    // Nest the legacy model config under a single `modelConfig` static (see
    // `DustStreamEndpointConfiguration`) so consumers can retrieve the full
    // `ModelConfigurationType` off the endpoint without spreading its fields
    // onto the class statics.
    static readonly modelConfig = FIREWORKS_DEEPSEEK_V4_FLASH_0731_MODEL_CONFIG;

    // V4 Flash has no `medium`: fold low/medium/high onto its low/high/max.
    static readonly configParsers = [mapReasoningEffortToLowHighMax];
  }

  return DustDeepSeekDeepSeekV4Flash0731;
}

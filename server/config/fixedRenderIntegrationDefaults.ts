// These are non-secret defaults for the existing HMD Render production service.
const HMD_PRODUCTION_SERVICE_ID = "srv-d6kibgtactks739u7vl0";

const HMD_DEFAULTS = {
  GREEN_API_POS_INSTANCE_ID: "7107601769",
  GREEN_API_POS_API_URL: "https://7107.api.greenapi.com",
  GREEN_API_POS_MEDIA_URL: "https://7107.api.greenapi.com",
  TRAINING_MEDIA_PROVIDER: "vercel",
  TRAINING_MEDIA_GATEWAY_URL: "https://erp-training-storage-access.vercel.app",
} as const;

type FixedIntegrationKey = keyof typeof HMD_DEFAULTS;
type Environment = Readonly<Record<string, string | undefined>>;

export function fixedRenderIntegrationValue(
  key: FixedIntegrationKey,
  env: Environment = process.env,
): string | undefined {
  // Explicit settings (including intentional empty strings) always take priority.
  if (env[key] !== undefined) return env[key];
  if (
    env.NODE_ENV !== "production" ||
    env.RENDER !== "true" ||
    env.RENDER_SERVICE_ID !== HMD_PRODUCTION_SERVICE_ID ||
    env.IS_PULL_REQUEST === "true"
  ) return undefined;

  if (
    (key === "GREEN_API_POS_API_URL" || key === "GREEN_API_POS_MEDIA_URL") &&
    (env.GREEN_API_POS_INSTANCE_ID ?? HMD_DEFAULTS.GREEN_API_POS_INSTANCE_ID).trim() !==
      HMD_DEFAULTS.GREEN_API_POS_INSTANCE_ID
  ) return undefined;

  if (
    key === "TRAINING_MEDIA_GATEWAY_URL" &&
    (env.TRAINING_MEDIA_PROVIDER ?? HMD_DEFAULTS.TRAINING_MEDIA_PROVIDER) !== "vercel"
  ) return undefined;

  return HMD_DEFAULTS[key];
}

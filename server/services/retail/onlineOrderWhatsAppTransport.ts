import { z } from "zod";
import { otpConfiguration } from "./onlineOrderOtpConfiguration";
import { baseUrl, greenApiRequestInit } from "../whatsappGreenApiTransport";
import type { WaSettings } from "../whatsappSettingsStore";

const destinationSchema = z
  .object({
    instanceId: z.string().regex(/^\d{5,25}$/),
    chatId: z.string().regex(/^\d{5,25}@(c|g)\.us$/),
  })
  .strict();
export type Destination = z.infer<typeof destinationSchema>;

export function configuredDestinations(env: NodeJS.ProcessEnv = process.env): Map<number, Destination> {
  // Staff notification delivery requires an explicit production rollout.
  if (
    !(
      ["development", "test"].includes(env.NODE_ENV ?? "") ||
      (env.NODE_ENV === "production" &&
        env.RETAIL_ONLINE_PRODUCTION_ENABLED === "true" &&
        env.RETAIL_ONLINE_ORDERING_ENABLED === "true" &&
        !!otpConfiguration(env))
    ) ||
    env.RETAIL_ONLINE_WHATSAPP_ENABLED !== "true"
  ) {
    return new Map();
  }
  try {
    const pairs = z
      .record(z.string().regex(/^[1-9]\d{0,9}$/), destinationSchema)
      .parse(JSON.parse(env.RETAIL_ONLINE_WHATSAPP_DESTINATIONS ?? "{}"));
    const companies = new Set((env.RETAIL_ONLINE_ORDER_COMPANIES ?? "").split(",").map((s) => s.trim()));
    return new Map(
      Object.entries(pairs)
        .filter(([key]) => companies.has(key) && Number(key) <= 2147483647)
        .map(([key, value]) => [Number(key), value])
    );
  } catch {
    return new Map();
  }
}

export type DeliveryResult =
  | { state: "accepted"; code: "provider_accepted"; idMessage: string }
  | { state: "failed" | "uncertain" | "queued"; code: string };

export async function sendOrderNotification(
  settings: WaSettings,
  destination: Destination,
  message: string,
  request: typeof fetch = fetch
): Promise<DeliveryResult> {
  if (!settings.enabled || settings.instanceId !== destination.instanceId || !settings.apiToken) {
    return { state: "failed", code: "instance_unavailable" };
  }
  if (!destinationSchema.safeParse(destination).success || !message || message.length > 19000) {
    return { state: "failed", code: "invalid_message" };
  }
  try {
    const response = await request(
      baseUrl(settings.instanceId, settings.apiToken, "sendMessage"),
      greenApiRequestInit({
        method: "POST",
        redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chatId: destination.chatId, message }),
      })
    );
    // Only a definitive rate-limit response is eligible for an automatic retry.
    if (response.status === 429) return { state: "queued", code: "provider_rate_limit" };
    if ([400, 401, 403, 404, 422].includes(response.status)) {
      return { state: "failed", code: `provider_http_${response.status}` };
    }
    if (!response.ok) return { state: "uncertain", code: "provider_outcome_unknown" };
    const receipt = z
      .object({ idMessage: z.string().regex(/^[A-Za-z0-9_.:-]{6,160}$/) })
      .safeParse(await response.json());
    return receipt.success
      ? { state: "accepted", code: "provider_accepted", idMessage: receipt.data.idMessage }
      : { state: "uncertain", code: "missing_provider_receipt" };
  } catch {
    return { state: "uncertain", code: "provider_outcome_unknown" };
  }
}

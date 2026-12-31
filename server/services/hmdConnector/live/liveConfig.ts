import type { ClientDefinition } from "hmd-system-connector/security";
import { connectorClients } from "../connectorClients";

export interface LiveConnectorConfig {
  /** Public address of this ERP, without a path. People add `<issuer>/mcp` to their AI assistant. */
  readonly issuer: string;
  readonly clients: readonly ClientDefinition[];
}

const PUBLIC_ADDRESS = /^https:\/\/[a-z0-9][a-z0-9.-]*[a-z0-9]$/;

// Start-up refusals are operator codes, explained in docs/hmd-connector-live.md.
/** Null when this server has no public address, as on a developer's computer. */
export function readLiveConnectorConfig(env: NodeJS.ProcessEnv = process.env): LiveConnectorConfig | null {
  const issuer = env.HMD_CONNECTOR_PUBLIC_URL || env.RENDER_EXTERNAL_URL;
  if (!issuer) return null;
  if (!PUBLIC_ADDRESS.test(issuer)) throw new Error("live_public_address");
  const clients = connectorClients(env.HMD_CONNECTOR_CHATGPT_CALLBACK_URL);
  if (!clients) throw new Error("live_chatgpt_callback");
  return { issuer, clients };
}

/** Emergency stop in the hosting settings, for when the ERP screen cannot be reached. */
export function connectorForcedOff(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.HMD_CONNECTOR_DISABLED === "1";
}

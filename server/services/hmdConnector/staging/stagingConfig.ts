import { isolatedDatabase } from "../isolatedHost";
import type { ClientDefinition } from "hmd-system-connector/security";

export interface StagingConfig {
  readonly issuer: string;
  readonly port: number;
  readonly clients: readonly ClientDefinition[];
  readonly staffPassword: string;
  readonly adminPassword: string;
}

// Claude publishes one fixed callback for its web, desktop and mobile apps.
const CLAUDE_CALLBACK = "https://claude.ai/api/mcp/auth_callback";
// ChatGPT shows its callback, with a per-connection id, when the connection is created.
const CHATGPT_CALLBACK =
  /^https:\/\/chatgpt\.com\/(?:connector\/oauth\/[A-Za-z0-9_-]{1,128}|connector_platform_oauth_redirect)$/;
const MIN_PASSWORD = 16;
const MAX_PASSWORD = 72;

// Start-up refusals are operator codes, explained in docs/hmd-connector-staging.md.
function publicAddress(env: NodeJS.ProcessEnv) {
  const issuer = env.HMD_STAGING_ISSUER || env.RENDER_EXTERNAL_URL || "";
  if (!/^https:\/\/[a-z0-9][a-z0-9.-]*[a-z0-9](?::\d{1,5})?$/.test(issuer)) throw new Error("staging_issuer");
  return issuer;
}

function password(value: string | undefined, code: string) {
  // bcrypt reads 72 bytes, so a longer value would be cut without warning.
  if (!value || value.length < MIN_PASSWORD || Buffer.byteLength(value) > MAX_PASSWORD) throw new Error(code);
  return value;
}

function registeredClients(env: NodeJS.ProcessEnv) {
  const clients: ClientDefinition[] = [{ type: "public", clientId: "claude", redirectUris: [CLAUDE_CALLBACK] }];
  const chatgpt = env.HMD_STAGING_CHATGPT_CALLBACK_URL;
  if (!chatgpt) return clients;
  if (!CHATGPT_CALLBACK.test(chatgpt)) throw new Error("staging_chatgpt_callback");
  return [...clients, { type: "public" as const, clientId: "chatgpt", redirectUris: [chatgpt] }];
}

/**
 * Settings for the hosted read-only test service. It keeps every guard of the
 * isolated host: `isolatedDatabase` still demands a test process and a
 * disposable database on this machine, so the live ERP database cannot be used.
 */
export function readStagingConfig(env: NodeJS.ProcessEnv = process.env): StagingConfig {
  isolatedDatabase();
  const staffPassword = password(env.HMD_STAGING_STAFF_PASSWORD, "staging_staff_password");
  const adminPassword = password(env.HMD_STAGING_ADMIN_PASSWORD, "staging_admin_password");
  if (staffPassword === adminPassword) throw new Error("staging_same_password");
  const port = Number(env.PORT || 10000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("staging_port");
  return Object.freeze({
    issuer: publicAddress(env),
    port,
    clients: registeredClients(env),
    staffPassword,
    adminPassword,
  });
}

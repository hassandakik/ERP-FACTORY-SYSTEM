import type { ClientDefinition } from "hmd-system-connector/security";

// Claude publishes one fixed callback for its web, desktop and mobile apps.
const CLAUDE: ClientDefinition = {
  type: "public",
  clientId: "claude",
  redirectUris: ["https://claude.ai/api/mcp/auth_callback"],
};
// ChatGPT shows its callback, with an id of its own, when the connection is created there.
const CHATGPT_CALLBACK =
  /^https:\/\/chatgpt\.com\/(?:connector\/oauth\/[A-Za-z0-9_-]{1,128}|connector_platform_oauth_redirect)$/;

/** The AI services that may connect: Claude, and ChatGPT once its callback is set. Null: a wrong callback. */
export function connectorClients(chatgptCallback: string | undefined): readonly ClientDefinition[] | null {
  if (!chatgptCallback) return [CLAUDE];
  if (!CHATGPT_CALLBACK.test(chatgptCallback)) return null;
  return [CLAUDE, { type: "public", clientId: "chatgpt", redirectUris: [chatgptCallback] }];
}

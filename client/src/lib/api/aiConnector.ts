import type { ApiEndpoint } from "./endpoints";

export interface AiConnectorPerson {
  id: string;
  username: string;
  role: string;
  enabled: boolean;
}

export interface AiConnectorOverview {
  status: "ready" | "stopped" | "no-address";
  enabled: boolean;
  changedAt: string | null;
  address: string | null;
  clientIds: string[];
  toolCount: number;
  people: AiConnectorPerson[];
}

/** Settings, AI assistant. Both writes answer with a password question before they open anything. */
export const AI_CONNECTOR_API = {
  overview: { path: "/api/admin/ai-connector" } as ApiEndpoint<string, AiConnectorOverview>,
  switch: { path: "/api/admin/ai-connector/switch" } as ApiEndpoint,
  access: { path: "/api/admin/ai-connector/access" } as ApiEndpoint,
};

import { logger } from "../../../lib/logger";
import { connectorForcedOff, readLiveConnectorConfig } from "./liveConfig";
import { createLiveConnector, type LiveConnector } from "./liveHost";

export type ConnectorState =
  | { readonly status: "ready"; readonly connector: LiveConnector }
  /** Turned off in the hosting settings, or its settings are wrong (see the server log). */
  | { readonly status: "stopped" }
  /** This server has no public address. */
  | { readonly status: "no-address" };

let current: ConnectorState | undefined;

function start(): ConnectorState {
  if (connectorForcedOff()) return { status: "stopped" };
  try {
    const config = readLiveConnectorConfig();
    if (!config) return { status: "no-address" };
    const connector = createLiveConnector(config);
    logger.info("[AiConnector] Ready", { address: connector.address, tools: connector.toolCount });
    return { status: "ready", connector };
  } catch (error) {
    // The ERP must open even when the connector cannot.
    logger.error("[AiConnector] Could not start; the ERP runs without it", { error });
    return { status: "stopped" };
  }
}

/** The one connector of this server process. */
export function currentConnector(): ConnectorState {
  current ??= start();
  return current;
}

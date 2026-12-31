import { AsyncLocalStorage } from "node:async_hooks";
import type { Request, Response } from "express";
import type { PoolClient } from "pg";
import { createLiveReadOnlyMcpHost } from "hmd-system-connector/mcp";
import { createNodeMcpHandler } from "hmd-system-connector/mcp/node-http";
import { createNodeMcpWire } from "hmd-system-connector/mcp/node-wire";
import type { SecurityStore, SecurityTransaction } from "hmd-system-connector/security";
import { createNodeSecurityCrypto } from "hmd-system-connector/security/node-crypto";
import { createPostgresSecurityStore } from "hmd-system-connector/security/postgres";
import { pool } from "../../../db";
import { runWithPinnedDbClient } from "../../../lib/pinnedDbClient";
import { clientAddressRateLimitKey } from "../../../security/clientAddress";
import { isTrustedOriginHost } from "../../../security/originHostPolicy";
import { CONNECTOR_VERSION } from "../connectorVersion";
import { isolatedBrowser, type OriginCheck } from "../isolatedBrowser";
import { isolatedPolicy } from "../isolatedPolicy";
import { limitConcurrency } from "./limitConcurrency";
import type { LiveConnectorConfig } from "./liveConfig";
import { liveIdentity } from "./liveIdentity";
import { liveRegistry } from "./liveRegistry";
import { connectorSwitchedOn } from "./liveSwitch";

/** Database connections the connector may hold at once. The ERP keeps the rest of its pool. */
const CONNECTIONS = 3;
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** Consent only from the connector's own address; the admin screen from any address the ERP answers on. */
function originCheck(issuer: string): OriginCheck {
  return (req, purpose) => {
    const { origin, host } = req.headers;
    if (purpose === "oauth_consent") return origin === issuer;
    if (!origin || !host || !URL.canParse(origin)) return false;
    return isTrustedOriginHost(new URL(origin).host, host);
  };
}

/**
 * The connector on the real ERP: look-ups only, for people an administrator
 * named, with their own ERP rights. It mounts nothing and opens no listener.
 */
export function createLiveConnector({ issuer, clients }: LiveConnectorConfig) {
  const crypto = createNodeSecurityCrypto();
  const current = new AsyncLocalStorage<SecurityTransaction<PoolClient>>();
  const records = createPostgresSecurityStore<PoolClient>(pool);
  const oneOf = limitConcurrency(CONNECTIONS);
  // An administrator never waits behind look-ups: switching off must work while they queue.
  const administration = new AsyncLocalStorage<true>();
  const store: SecurityStore<PoolClient> = {
    transaction: (work) => {
      const run = () =>
        records.transaction((tx) => current.run(tx, () => runWithPinnedDbClient(tx.context, () => work(tx))));
      return administration.getStore() ? run() : oneOf(run);
    },
  };
  const identity = liveIdentity();
  const registry = liveRegistry();
  const browser = isolatedBrowser(store, crypto, identity, originCheck(issuer));
  const host = createLiveReadOnlyMcpHost<PoolClient>({
    environment: "live-read-only",
    issuer,
    version: CONNECTOR_VERSION,
    tools: registry.tools,
    pageSize: 100,
    wire: createNodeMcpWire(),
    // For each address. Everyone who uses Claude shares the few addresses of that service.
    requestsPerMinute: 1200,
    // One broad question can take dozens of look-ups.
    actorRequestsPerMinute: 120,
    security: {
      environment: "live-read-only",
      resource: issuer + "/mcp",
      store,
      crypto,
      clock: { now: Date.now },
      clients,
      identity: {
        getEmployee: identity.readEmployee,
        isConnectorEnabled: connectorSwitchedOn,
        listCompanies: identity.listCompanies,
        verifyBrowserProof: browser.verifyBrowserProof,
      },
      policy: isolatedPolicy(identity, registry, crypto, () => current.getStore()),
      operations: [],
      ttl: { accessMs: 10 * MINUTE, refreshMs: 30 * DAY },
    },
    browserFactory: () => browser.consent,
  });
  const { setEnrollment } = browser.enrollment(host.admin);
  return Object.freeze({
    address: issuer + "/mcp",
    clientIds: clients.map((client) => client.clientId),
    toolCount: host.toolCount,
    store: records,
    handler: createNodeMcpHandler<Request, Response>(host, {
      resolveBrowserContext: browser.context,
      resolvePeer: clientAddressRateLimitKey,
    }),
    setEnrollment: (...change: Parameters<typeof setEnrollment>) =>
      administration.run(true, () => setEnrollment(...change)),
  });
}
export type LiveConnector = ReturnType<typeof createLiveConnector>;

/**
 * Cross-instance invalidation of in-process caches (audit item 4.8,
 * docs/engineering/multi-instance.md).
 *
 * Some caches are cleared explicitly after a write (a company exchange-rate
 * save clears that company's financial summaries). The clear used to reach
 * only the instance that handled the write; the others kept serving the old
 * figures until their TTL (up to five minutes for group snapshots). Every
 * explicit invalidation is now also published on a PostgreSQL NOTIFY channel,
 * the mechanism the read microcache and the realtime relay already use; every
 * instance LISTENs and runs the same local invalidation for what the others
 * published.
 */
import { randomUUID } from "node:crypto";
import type { Notification, Pool, PoolClient } from "pg";

import { isRecord } from "@shared/typeGuards";
import { logger } from "./logger";

export const CACHE_INVALIDATION_CHANNEL = "erp_cache_invalidate";
const RECONNECT_DELAY_MS = 5_000;

/** The invalidations that can cross instances; each kind has one local handler. */
const CACHE_INVALIDATION_KINDS = ["company-fx-rate", "company-settings", "company-rules"] as const;
export type CacheInvalidationKind = (typeof CACHE_INVALIDATION_KINDS)[number];

export interface CacheInvalidationMessage {
  kind: CacheInvalidationKind;
  companyId: number;
}

type Handlers = Record<CacheInvalidationKind, (companyId: number) => void>;

export interface ClusterCacheInvalidationBus {
  readonly instanceId: string;
  isReady: () => boolean;
  publish: (message: CacheInvalidationMessage) => Promise<void>;
  stop: () => Promise<void>;
}

export interface ClusterCacheInvalidationOptions {
  pool: Pick<Pool, "connect" | "query">;
  handlers: Handlers;
  instanceId?: string;
  reconnectDelayMs?: number;
}

function parse(payload: string | undefined): (CacheInvalidationMessage & { sourceInstanceId: string }) | null {
  if (!payload?.startsWith("{")) return null;
  try {
    const parsed = JSON.parse(payload) as unknown;
    if (!isRecord(parsed) || parsed.version !== 1 || typeof parsed.sourceInstanceId !== "string") return null;
    const companyId = Number(parsed.companyId);
    const kind = CACHE_INVALIDATION_KINDS.find((known) => known === parsed.kind);
    if (!kind || !Number.isSafeInteger(companyId) || companyId <= 0) return null;
    return { kind, companyId, sourceInstanceId: parsed.sourceInstanceId };
  } catch {
    return null;
  }
}

export function startClusterCacheInvalidation({
  pool,
  handlers,
  instanceId = `${process.env.RENDER_INSTANCE_ID || process.pid}-${randomUUID()}`,
  reconnectDelayMs = RECONNECT_DELAY_MS,
}: ClusterCacheInvalidationOptions): ClusterCacheInvalidationBus {
  let ready = false;
  let stopped = false;
  let activeClient: PoolClient | null = null;
  let reconnectTimer: NodeJS.Timeout | null = null;

  const detach = (client: PoolClient) => {
    client.removeAllListeners("notification");
    client.removeAllListeners("error");
    client.removeAllListeners("end");
    client.release(true);
  };

  const scheduleReconnect = () => {
    if (reconnectTimer || stopped) return;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      void connect();
    }, reconnectDelayMs);
    reconnectTimer.unref();
  };

  const handleDisconnect = (client: PoolClient, error?: unknown) => {
    if (activeClient !== client) return;
    activeClient = null;
    ready = false;
    detach(client);
    logger.warn("[Cache] cross-instance invalidation listener disconnected", { error });
    scheduleReconnect();
  };

  const connect = async () => {
    if (stopped) return;
    let client: PoolClient | null = null;
    try {
      client = await pool.connect();
      const connected = client;
      activeClient = connected;
      connected.on("notification", (notification: Notification) => {
        if (notification.channel !== CACHE_INVALIDATION_CHANNEL) return;
        const message = parse(notification.payload);
        if (!message || message.sourceInstanceId === instanceId) return;
        try {
          handlers[message.kind](message.companyId);
        } catch (error) {
          logger.warn("[Cache] cross-instance invalidation handler failed", { kind: message.kind, error });
        }
      });
      connected.on("error", (error) => handleDisconnect(connected, error));
      connected.on("end", () => handleDisconnect(connected));
      await connected.query(`LISTEN ${CACHE_INVALIDATION_CHANNEL}`);
      if (stopped) {
        activeClient = null;
        detach(connected);
        return;
      }
      ready = true;
    } catch (error) {
      ready = false;
      if (client) {
        if (activeClient === client) activeClient = null;
        detach(client);
      }
      logger.warn("[Cache] cross-instance invalidation listener failed to start", { error });
      scheduleReconnect();
    }
  };

  const started = connect();

  return {
    instanceId,
    isReady: () => ready,
    publish: async (message) => {
      if (stopped) return;
      const payload = JSON.stringify({ version: 1, sourceInstanceId: instanceId, ...message });
      try {
        await pool.query("SELECT pg_notify($1, $2)", [CACHE_INVALIDATION_CHANNEL, payload]);
      } catch (error) {
        logger.warn("[Cache] cross-instance invalidation publish failed", { kind: message.kind, error });
      }
    },
    stop: async () => {
      stopped = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = null;
      await started;
      ready = false;
      const client = activeClient;
      activeClient = null;
      if (client) detach(client);
    },
  };
}

import { randomUUID } from "node:crypto";
import type { Notification, Pool, PoolClient } from "pg";
import { isRecord } from "@shared/typeGuards";
import { logger } from "./logger";
import type { BroadcastOptions } from "../wsServerHelpers";

/**
 * Cross-instance fan-out of WebSocket broadcasts.
 *
 * Sockets live in one process. A write handled by one app instance used to
 * reach only the browsers connected to that instance; during a rolling deploy
 * (two instances overlap) or with a second instance, the others never heard
 * about it. Every broadcast is now also published on a PostgreSQL NOTIFY
 * channel (the same mechanism the read microcache uses); every instance
 * LISTENs and delivers what other instances published to its own sockets.
 *
 * NOTIFY payloads are capped by PostgreSQL at 8000 bytes. A larger message
 * (a long chat message) is delivered locally only and logged.
 */
export const REALTIME_BROADCAST_CHANNEL = "erp_realtime_broadcast";
const MAX_NOTIFY_PAYLOAD_BYTES = 7_900;
const RECONNECT_DELAY_MS = 5_000;

interface RelayEnvelope {
  version: 1;
  sourceInstanceId: string;
  data: string;
  options: BroadcastOptions;
}

export interface RealtimeBroadcastRelay {
  readonly instanceId: string;
  isReady: () => boolean;
  publish: (data: string, options: BroadcastOptions) => Promise<void>;
  stop: () => Promise<void>;
}

export interface RealtimeBroadcastRelayOptions {
  pool: Pick<Pool, "connect" | "query">;
  /** Deliver a message another instance published to this instance's sockets. */
  onRemoteBroadcast: (data: string, options: BroadcastOptions) => void;
  instanceId?: string;
  reconnectDelayMs?: number;
}

function cleanOptions(value: unknown): BroadcastOptions {
  if (!isRecord(value)) return {};
  const options: BroadcastOptions = {};
  const companyId = Number(value.companyId);
  if (Number.isSafeInteger(companyId) && companyId > 0) options.companyId = companyId;
  if (Array.isArray(value.userIds)) {
    options.userIds = value.userIds.filter((id): id is string => typeof id === "string" && id.length > 0);
  }
  if (typeof value.excludeRealtimeClientId === "string")
    options.excludeRealtimeClientId = value.excludeRealtimeClientId;
  return options;
}

export function parseRelayEnvelope(payload: string | undefined): RelayEnvelope | null {
  if (!payload?.startsWith("{")) return null;
  try {
    const parsed = JSON.parse(payload) as unknown;
    if (!isRecord(parsed) || parsed.version !== 1) return null;
    if (typeof parsed.sourceInstanceId !== "string" || typeof parsed.data !== "string") return null;
    return {
      version: 1,
      sourceInstanceId: parsed.sourceInstanceId,
      data: parsed.data,
      options: cleanOptions(parsed.options),
    };
  } catch {
    return null;
  }
}

export function startRealtimeBroadcastRelay({
  pool,
  onRemoteBroadcast,
  instanceId = `${process.env.RENDER_INSTANCE_ID || process.pid}-${randomUUID()}`,
  reconnectDelayMs = RECONNECT_DELAY_MS,
}: RealtimeBroadcastRelayOptions): RealtimeBroadcastRelay {
  let ready = false;
  let stopped = false;
  let activeClient: PoolClient | null = null;
  let reconnectTimer: NodeJS.Timeout | null = null;

  const scheduleReconnect = () => {
    if (reconnectTimer || stopped) return;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      void connect();
    }, reconnectDelayMs);
    reconnectTimer.unref();
  };

  const detachClient = (client: PoolClient) => {
    client.removeAllListeners("notification");
    client.removeAllListeners("error");
    client.removeAllListeners("end");
    client.release(true);
  };

  const handleDisconnect = (client: PoolClient, error?: unknown) => {
    if (activeClient !== client) return;
    activeClient = null;
    ready = false;
    detachClient(client);
    logger.warn("[WS] Realtime broadcast listener disconnected", { error });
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
        if (notification.channel !== REALTIME_BROADCAST_CHANNEL) return;
        const envelope = parseRelayEnvelope(notification.payload);
        if (!envelope || envelope.sourceInstanceId === instanceId) return;
        onRemoteBroadcast(envelope.data, envelope.options);
      });
      connected.on("error", (error) => handleDisconnect(connected, error));
      connected.on("end", () => handleDisconnect(connected));
      await connected.query(`LISTEN ${REALTIME_BROADCAST_CHANNEL}`);
      if (stopped) {
        activeClient = null;
        detachClient(connected);
        return;
      }
      ready = true;
    } catch (error) {
      ready = false;
      if (client) {
        if (activeClient === client) activeClient = null;
        detachClient(client);
      }
      logger.warn("[WS] Realtime broadcast listener failed to start", { error });
      scheduleReconnect();
    }
  };

  const started = connect();

  return {
    instanceId,
    isReady: () => ready,
    publish: async (data, options) => {
      if (stopped) return;
      const payload = JSON.stringify({
        version: 1,
        sourceInstanceId: instanceId,
        data,
        options,
      } satisfies RelayEnvelope);
      if (Buffer.byteLength(payload) > MAX_NOTIFY_PAYLOAD_BYTES) {
        logger.info("[WS] Broadcast too large for the cross-instance channel; delivered on this instance only", {
          bytes: Buffer.byteLength(payload),
        });
        return;
      }
      try {
        await pool.query("SELECT pg_notify($1, $2)", [REALTIME_BROADCAST_CHANNEL, payload]);
      } catch (error) {
        logger.warn("[WS] Realtime broadcast publish failed", { error });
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
      if (client) detachClient(client);
    },
  };
}

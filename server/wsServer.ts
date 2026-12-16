import "./lib/observabilityBootstrap";
import { randomUUID } from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";
import type { IncomingMessage, Server } from "http";
import type { Express, RequestHandler } from "express";
import { runWithTraceContext } from "./lib/traceContext";
import { logger } from "./lib/logger";
import {
  startRealtimeBroadcastRelay,
  type RealtimeBroadcastRelay,
  type RealtimeBroadcastRelayOptions,
} from "./lib/realtimeBroadcastRelay";
import { isAllowedWebSocketOrigin } from "./security/originGuard";
import {
  normalizeBroadcastCompanyIds,
  normalizeBroadcastUserId,
  shouldDeliverBroadcastToCompanies,
  shouldDeliverBroadcastToUser,
} from "./lib/broadcastScope";
import {
  cleanupScreenFeedWebSocket,
  type ScreenFeedSocketContext,
} from "./services/screen-feed-web-socket-transport/screenFeedWebSocketTransport";
import { cleanupRemoteControlWebSocket } from "./services/remote-control-web-socket-transport/remoteControlWebSocketTransport";
import {
  cleanSessionText,
  rawDataBuffer,
  parseJsonMessage,
  handleAuthenticatedSocketMessage,
  type SessionResolution,
  type SessionResolver,
  type SessionUpgradeRequest,
  type BroadcastOptions,
} from "./wsServerHelpers";
export type { BroadcastOptions } from "./wsServerHelpers";

let wss: WebSocketServer | null = null;
let resolveSession: SessionResolver | null = null;
let relay: RealtimeBroadcastRelay | null = null;

/**
 * Largest message a browser may send. The biggest valid one is a remote
 * support screen frame (900 KB plus its header, see
 * REMOTE_SUPPORT_MAX_FRAME_BYTES); the `ws` default is 100 MiB.
 */
export const WS_MAX_PAYLOAD_BYTES = 1024 * 1024;
/** A socket that has not answered a ping within one interval is dead and is terminated. */
export const WS_HEARTBEAT_INTERVAL_MS = 30_000;
/** Broadcasts are skipped for a socket that has this much unsent data queued (a stalled client). */
const WS_MAX_BUFFERED_BYTES = 4 * 1024 * 1024;

export interface SetupWsOptions {
  /** Pool used to relay broadcasts between app instances over LISTEN/NOTIFY. */
  relayPool?: RealtimeBroadcastRelayOptions["pool"];
  heartbeatIntervalMs?: number;
}

const socketCompanies = new WeakMap<WebSocket, readonly number[] | null>();
const socketUsers = new WeakMap<WebSocket, string | null>();
const socketRealtimeClientIds = new WeakMap<WebSocket, string | null>();
const socketRemoteContexts = new WeakMap<WebSocket, ScreenFeedSocketContext>();

function positiveCompanyId(value: unknown): number | null {
  const companyId = Number(value);
  return Number.isInteger(companyId) && companyId > 0 ? companyId : null;
}

function upgradeResponseStub() {
  // The rest parameters let the stub stand in for Response's methods; every
  // call is ignored exactly as before.
  const noop = (..._args: never[]): void => undefined;
  return {
    setHeader: noop,
    getHeader: (..._args: never[]): unknown => undefined,
    removeHeader: noop,
    writeHead: noop,
    write: (..._args: never[]): boolean => true,
    end: noop,
    on: noop,
    once: noop,
    emit: (..._args: never[]): boolean => false,
    headersSent: false,
    finished: false,
  };
}

function sessionCompanyResolver(sessionMiddleware: RequestHandler): SessionResolver {
  return (request) =>
    new Promise((resolve) => {
      let settled = false;
      const finish = (result: SessionResolution) => {
        if (settled) return;
        settled = true;
        resolve(result);
      };

      try {
        sessionMiddleware(
          request as Parameters<RequestHandler>[0],
          upgradeResponseStub() as Parameters<RequestHandler>[1],
          (error?: unknown) => {
            if (error) {
              logger.warn("[WS] Session-store lookup failed for a socket.", { error });
              finish({ status: "unresolved" });
              return;
            }

            const session = (request as SessionUpgradeRequest).session;
            const companyIds = normalizeBroadcastCompanyIds([session?.currentCompanyId, session?.factoryCompanyId]);
            const userId = normalizeBroadcastUserId(session?.userId);
            if (companyIds.length > 0 || userId) {
              finish({
                status: "resolved",
                companyIds,
                userId,
                username: cleanSessionText(session?.username) || userId || "",
                role: cleanSessionText(session?.currentRole) || cleanSessionText(session?.role),
                companyId: positiveCompanyId(session?.currentCompanyId) ?? positiveCompanyId(session?.factoryCompanyId),
              });
              return;
            }
            finish({ status: "missing" });
          }
        );
      } catch (error) {
        logger.warn("[WS] Could not resolve the session for a socket.", { error });
        finish({ status: "unresolved" });
      }

      setTimeout(() => finish({ status: "unresolved" }), 5_000).unref?.();
    });
}

function sendRealtimeReady(ws: WebSocket): void {
  if (ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify({ type: "realtime:ready" }));
}

export function registerWebSocketHttpFallback(app: Express): void {
  app.get("/ws", (_req, res) => {
    res.setHeader("Upgrade", "websocket");
    res.status(426).end();
  });
}

export function setupWS(server: Server, sessionMiddleware?: RequestHandler, options: SetupWsOptions = {}): void {
  const heartbeatIntervalMs = options.heartbeatIntervalMs ?? WS_HEARTBEAT_INTERVAL_MS;
  wss = new WebSocketServer({
    server,
    path: "/ws",
    maxPayload: WS_MAX_PAYLOAD_BYTES,
    verifyClient: verifyWebSocketOrigin,
  });
  resolveSession = sessionMiddleware ? sessionCompanyResolver(sessionMiddleware) : null;
  relay = options.relayPool
    ? startRealtimeBroadcastRelay({ pool: options.relayPool, onRemoteBroadcast: deliverLocally })
    : null;

  wss.on("connection", (ws, request) => {
    const connectionId = `websocket-${randomUUID()}`;
    socketCompanies.set(ws, null);
    socketUsers.set(ws, null);
    socketRealtimeClientIds.set(ws, null);

    if (resolveSession) {
      void resolveSession(request)
        .then((result) => {
          if (result.status === "resolved") {
            socketCompanies.set(ws, result.companyIds);
            socketUsers.set(ws, result.userId);
            if (result.userId) {
              socketRemoteContexts.set(ws, {
                userId: result.userId,
                username: result.username,
                role: result.role,
                companyId: result.companyId,
              });
            }
            sendRealtimeReady(ws);
            return;
          }
          if (result.status === "unresolved" && ws.readyState !== WebSocket.CLOSED) {
            logger.warn("[WS] Closing socket after unresolved session context; client should reconnect.");
            ws.close(1013, "Session context unavailable");
          }
        })
        .catch((error) => {
          logger.warn("[WS] Closing socket after unexpected session-resolution failure.", { error });
          if (ws.readyState !== WebSocket.CLOSED) ws.close(1013, "Session context unavailable");
        });
    } else {
      sendRealtimeReady(ws);
    }

    runWithTraceContext(
      {
        requestId: connectionId,
        routeTemplate: "/ws",
        buildVersion: process.env.BUILD_VERSION || process.env.RENDER_GIT_COMMIT?.substring(0, 8) || "dev",
        source: "websocket",
      },
      () => {
        ws.on("error", () => {
          // A listener prevents socket errors from crashing the process; the "close" handler does the cleanup.
        });

        ws.on("message", (data, isBinary) => {
          runWithTraceContext(
            {
              requestId: `websocket-message-${randomUUID()}`,
              routeTemplate: "/ws:message",
              buildVersion: process.env.BUILD_VERSION || process.env.RENDER_GIT_COMMIT?.substring(0, 8) || "dev",
              source: "websocket",
            },
            () => {
              if (!isBinary) {
                const message = parseJsonMessage(rawDataBuffer(data));
                if (message?.type === "realtime:identify") {
                  socketRealtimeClientIds.set(ws, cleanSessionText(message.clientId, 128) || null);
                  return;
                }
              }
              const context = socketRemoteContexts.get(ws);
              if (!context) return;
              void handleAuthenticatedSocketMessage(ws, context, data, isBinary).catch((error) => {
                logger.warn("[WS] Remote-support message failed.", { error });
              });
            }
          );
        });

        // Dead-peer cleanup: a socket that did not answer the previous ping
        // (a laptop that slept, a dropped mobile link) is terminated instead of
        // lingering with its send buffer.
        let alive = true;
        ws.on("pong", () => {
          alive = true;
        });
        const pingInterval = setInterval(() => {
          if (ws.readyState !== WebSocket.OPEN) return;
          if (!alive) {
            ws.terminate();
            return;
          }
          alive = false;
          ws.ping();
        }, heartbeatIntervalMs);
        pingInterval.unref?.();

        ws.on("close", () => {
          clearInterval(pingInterval);
          cleanupRemoteControlWebSocket(ws);
          cleanupScreenFeedWebSocket(ws);
          socketRemoteContexts.delete(ws);
          socketCompanies.delete(ws);
          socketUsers.delete(ws);
          socketRealtimeClientIds.delete(ws);
        });
      }
    );
  });
}

function shouldDeliver(client: WebSocket, options: BroadcastOptions): boolean {
  if (!shouldDeliverBroadcastToCompanies(socketCompanies.get(client), options.companyId)) return false;
  if (!shouldDeliverBroadcastToUser(socketUsers.get(client), options.userIds)) return false;
  if (options.excludeRealtimeClientId && socketRealtimeClientIds.get(client) === options.excludeRealtimeClientId) {
    return false;
  }
  return true;
}

/**
 * Sends `message` to the matching sockets of every app instance: this one
 * directly, the others through the LISTEN/NOTIFY relay.
 */
export function broadcast(message: object, options: BroadcastOptions = {}): void {
  if (!wss) return;
  const data = JSON.stringify(message);
  deliverLocally(data, options);
  void relay?.publish(data, options);
}

/** Stops the server and the relay (tests and shutdown). */
export async function closeWS(): Promise<void> {
  const current = wss;
  const currentRelay = relay;
  wss = null;
  relay = null;
  resolveSession = null;
  await currentRelay?.stop();
  if (!current) return;
  for (const client of current.clients) client.terminate();
  await new Promise<void>((resolve) => current.close(() => resolve()));
}

function deliverLocally(data: string, options: BroadcastOptions): void {
  if (!wss) return;
  runWithTraceContext(
    {
      requestId: `websocket-broadcast-${randomUUID()}`,
      routeTemplate: "/ws:broadcast",
      buildVersion: process.env.BUILD_VERSION || process.env.RENDER_GIT_COMMIT?.substring(0, 8) || "dev",
      source: "websocket",
    },
    () => {
      let delivered = 0;
      let skipped = 0;
      wss?.clients.forEach((client) => {
        if (client.readyState !== WebSocket.OPEN) return;
        if (!shouldDeliver(client, options) || client.bufferedAmount > WS_MAX_BUFFERED_BYTES) {
          skipped += 1;
          return;
        }
        client.send(data);
        delivered += 1;
      });
      recordBroadcast(delivered, skipped);
    }
  );
}

const BROADCAST_REPORT_INTERVAL_MS = 5 * 60_000;
let broadcastCount = 0;
let deliveredCount = 0;
let skippedCount = 0;
let lastReportAt = Date.now();

function recordBroadcast(delivered: number, skipped: number): void {
  broadcastCount += 1;
  deliveredCount += delivered;
  skippedCount += skipped;

  const elapsed = Date.now() - lastReportAt;
  if (elapsed < BROADCAST_REPORT_INTERVAL_MS) return;

  logger.info("[WS] Broadcast volume", {
    broadcasts: broadcastCount,
    messagesDelivered: deliveredCount,
    messagesSkippedByScope: skippedCount,
    windowMinutes: Math.round(elapsed / 60_000),
  });

  broadcastCount = 0;
  deliveredCount = 0;
  skippedCount = 0;
  lastReportAt = Date.now();
}

function verifyWebSocketOrigin({ origin, req }: { origin: string | undefined; req: IncomingMessage }) {
  if (isAllowedWebSocketOrigin(origin, req.headers.host)) return true;
  logger.warn("[WS] Refused a WebSocket upgrade from another origin.", { origin, host: req.headers.host });
  return false;
}

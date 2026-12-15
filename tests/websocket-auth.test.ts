import express, { type Request, type RequestHandler } from "express";
import type { Server } from "http";
import request from "supertest";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";

type MockHandler = (...args: unknown[]) => void;

interface MockSocket {
  readyState: number;
  send: Mock<(data: unknown) => void>;
  ping: Mock<() => void>;
  close: Mock<(code?: number, reason?: string) => void>;
}

interface MockServer {
  connect(socket: MockSocket, request?: unknown): void;
}

interface HarnessOptions {
  verifyClient(info: { origin: string | undefined; req: { headers: { host: string } }; secure: boolean }): boolean;
}

const harness = vi.hoisted(() => ({
  server: null as MockServer | null,
  options: null as HarnessOptions | null,
  SocketClass: null as (new () => MockSocket) | null,
}));

function newSocket(): MockSocket {
  if (!harness.SocketClass) throw new Error("ws mock not initialised");
  return new harness.SocketClass();
}

function connect(socket: MockSocket): void {
  if (!harness.server) throw new Error("websocket server not created");
  harness.server.connect(socket, {});
}

vi.mock("../server/lib/observabilityBootstrap", () => ({}));
vi.mock("../server/lib/traceContext", () => ({
  runWithTraceContext: (_ctx: unknown, fn: () => unknown) => fn(),
}));
vi.mock("../server/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock("ws", () => {
  class MockWebSocket {
    static OPEN = 1;
    static CLOSED = 3;
    readyState = MockWebSocket.OPEN;
    send = vi.fn<(data: unknown) => void>();
    ping = vi.fn<() => void>();
    close = vi.fn((code?: number, reason?: string) => {
      this.readyState = MockWebSocket.CLOSED;
      this.emit("close", code, reason);
    });
    private handlers = new Map<string, MockHandler[]>();

    on(event: string, handler: MockHandler) {
      const list = this.handlers.get(event) ?? [];
      list.push(handler);
      this.handlers.set(event, list);
      return this;
    }

    emit(event: string, ...args: unknown[]) {
      for (const handler of this.handlers.get(event) ?? []) handler(...args);
    }
  }

  class MockWebSocketServer {
    clients = new Set<MockSocket>();
    private handlers = new Map<string, MockHandler[]>();

    constructor(options: unknown) {
      harness.server = this;
      harness.options = options as HarnessOptions;
    }

    on(event: string, handler: MockHandler) {
      const list = this.handlers.get(event) ?? [];
      list.push(handler);
      this.handlers.set(event, list);
      return this;
    }

    connect(socket: MockSocket, request: unknown = {}) {
      this.clients.add(socket);
      for (const handler of this.handlers.get("connection") ?? []) handler(socket, request);
    }
  }

  harness.SocketClass = MockWebSocket;
  return { WebSocket: MockWebSocket, WebSocketServer: MockWebSocketServer };
});

import { WebSocket } from "ws";
import { broadcast, registerWebSocketHttpFallback, setupWS } from "../server/wsServer";
import { defined } from "@shared/defined";

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

describe("Phase 33F websocket auth and broadcast scoping", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    harness.server = null;
  });

  it("returns 426 for plain HTTP requests to the websocket endpoint", async () => {
    const app = express();
    registerWebSocketHttpFallback(app);

    const response = await request(app).get("/ws");

    expect(response.status).toBe(426);
    expect(response.headers.upgrade).toBe("websocket");
    expect(response.text).toBe("");
  });

  it("refuses upgrades from another site's origin and allows the app's own origins", () => {
    setupWS({} as Server);
    const verify = (origin: string | undefined, host = "erp.example.com") =>
      defined(harness.options, "harness.options").verifyClient({ origin, req: { headers: { host } }, secure: true });
    expect(verify("https://attacker.example")).toBe(false);
    expect(verify("null")).toBe(false);
    expect(verify("https://erp.example.com")).toBe(true);
    expect(verify("capacitor://localhost")).toBe(true);
    expect(verify(undefined)).toBe(true);
  });

  it("marks an authenticated socket ready only after session company/user scope resolves", async () => {
    setupWS({} as Server, ((req, _res, next) => {
      req.session = { userId: "user-7", currentCompanyId: 7, factoryCompanyId: 11 } as Request["session"];
      next();
    }) satisfies RequestHandler);

    const socket = newSocket();
    connect(socket);
    await flush();

    expect(socket.send).toHaveBeenCalledWith(JSON.stringify({ type: "realtime:ready" }));

    broadcast({ type: "invalidate", topic: "inventory" }, { companyId: 7, userIds: ["user-7"] });
    expect(socket.send).toHaveBeenCalledWith(JSON.stringify({ type: "invalidate", topic: "inventory" }));
    socket.close();
  });

  it("fails closed for scoped broadcasts when a socket has no authenticated session context", async () => {
    setupWS({} as Server, ((req, _res, next) => {
      req.session = {} as Request["session"];
      next();
    }) satisfies RequestHandler);

    const socket = newSocket();
    connect(socket);
    await flush();

    expect(socket.send).not.toHaveBeenCalled();
    broadcast({ type: "invalidate" }, { companyId: 7 });
    expect(socket.send).not.toHaveBeenCalled();
    socket.close();
  });

  it("closes sockets when session resolution fails instead of leaving them permanently unscoped", async () => {
    setupWS({} as Server, ((_req, _res, next) => {
      next(new Error("session store unavailable"));
    }) satisfies RequestHandler);

    const socket = newSocket();
    connect(socket);
    await flush();

    expect(socket.close).toHaveBeenCalledWith(1013, "Session context unavailable");
  });

  it("supports intentionally unscoped deployments while still filtering non-open sockets", async () => {
    setupWS({} as Server);
    const openSocket = newSocket();
    const closedSocket = newSocket();
    closedSocket.readyState = WebSocket.CLOSED;
    connect(openSocket);
    connect(closedSocket);
    await flush();

    expect(openSocket.send).toHaveBeenCalledWith(JSON.stringify({ type: "realtime:ready" }));
    openSocket.send.mockClear();
    closedSocket.send.mockClear();

    broadcast({ type: "system-ping" });
    expect(openSocket.send).toHaveBeenCalledWith(JSON.stringify({ type: "system-ping" }));
    expect(closedSocket.send).not.toHaveBeenCalled();
    openSocket.close();
  });
});

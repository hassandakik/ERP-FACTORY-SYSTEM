/**
 * Realtime broadcasts reach the sockets of every app instance, not only the
 * instance that handled the write: each broadcast is relayed through a
 * PostgreSQL NOTIFY channel that every instance LISTENs to (real database).
 * The WebSocket server also caps message size and terminates dead peers.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import pg from "pg";
import { WebSocket } from "ws";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { startRealtimeBroadcastRelay, type RealtimeBroadcastRelay } from "../server/lib/realtimeBroadcastRelay";
import { broadcast, closeWS, setupWS, WS_MAX_PAYLOAD_BYTES } from "../server/wsServer";
import type { BroadcastOptions } from "../server/wsServerHelpers";

let pool: pg.Pool;
const relays: RealtimeBroadcastRelay[] = [];
const sockets: WebSocket[] = [];
let server: Server | null = null;

beforeAll(() => {
  pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 6 });
});

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.terminate();
  await Promise.all(relays.splice(0).map((relay) => relay.stop()));
  await closeWS();
  if (server) await new Promise<void>((resolve) => server?.close(() => resolve()));
  server = null;
});

afterAll(async () => {
  await pool.end();
});

function startRelay(onRemoteBroadcast: (data: string, options: BroadcastOptions) => void) {
  const relay = startRealtimeBroadcastRelay({ pool, onRemoteBroadcast });
  relays.push(relay);
  return relay;
}

async function startWsInstance(heartbeatIntervalMs?: number): Promise<string> {
  server = createServer();
  setupWS(server, undefined, { relayPool: pool, heartbeatIntervalMs });
  await new Promise<void>((resolve) => server?.listen(0, "127.0.0.1", resolve));
  return `ws://127.0.0.1:${(server.address() as AddressInfo).port}/ws`;
}

async function connect(
  url: string,
  options: { autoPong?: boolean } = {}
): Promise<{
  socket: WebSocket;
  messages: unknown[];
}> {
  const socket = new WebSocket(url, { origin: new URL(url.replace("ws:", "http:")).origin, ...options });
  sockets.push(socket);
  const messages: unknown[] = [];
  socket.on("message", (data) => messages.push(JSON.parse(String(data))));
  await new Promise<void>((resolve, reject) => {
    socket.once("open", () => resolve());
    socket.once("error", reject);
  });
  await vi.waitFor(() => expect(messages).toContainEqual({ type: "realtime:ready" }));
  return { socket, messages };
}

describe("realtime broadcast relay", () => {
  it("delivers a broadcast published by one instance to every other instance, not back to itself", async () => {
    const receivedA: Array<[string, BroadcastOptions]> = [];
    const receivedB: Array<[string, BroadcastOptions]> = [];
    const a = startRelay((data, options) => receivedA.push([data, options]));
    const b = startRelay((data, options) => receivedB.push([data, options]));
    await vi.waitFor(() => expect(a.isReady() && b.isReady()).toBe(true));

    const data = JSON.stringify({ type: "invalidate", topics: ["accounting"] });
    await a.publish(data, { companyId: 7, excludeRealtimeClientId: "tab-1" });

    await vi.waitFor(() => expect(receivedB).toEqual([[data, { companyId: 7, excludeRealtimeClientId: "tab-1" }]]));
    expect(receivedA).toEqual([]);
  });

  it("delivers to the sockets of this instance a broadcast made by another instance", async () => {
    const url = await startWsInstance();
    const { messages } = await connect(url);
    const otherInstance = startRelay(() => undefined);
    await vi.waitFor(() => expect(otherInstance.isReady()).toBe(true));

    await otherInstance.publish(JSON.stringify({ type: "invalidate", topics: ["inventory"] }), {});
    // Scoped to a company this unauthenticated socket does not belong to.
    await otherInstance.publish(JSON.stringify({ type: "invalidate", topics: ["sales"] }), { companyId: 99 });

    await vi.waitFor(() => expect(messages).toContainEqual({ type: "invalidate", topics: ["inventory"] }));
    expect(messages).not.toContainEqual({ type: "invalidate", topics: ["sales"] });
  });

  it("publishes this instance's broadcasts for the other instances", async () => {
    const url = await startWsInstance();
    const { messages } = await connect(url);
    const received: Array<[string, BroadcastOptions]> = [];
    const otherInstance = startRelay((data, options) => received.push([data, options]));
    await vi.waitFor(() => expect(otherInstance.isReady()).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 200));

    broadcast({ type: "invalidate", topics: ["factory"] }, { companyId: 5 });

    await vi.waitFor(() =>
      expect(received).toEqual([[JSON.stringify({ type: "invalidate", topics: ["factory"] }), { companyId: 5 }]])
    );
    // Delivered locally once, not a second time through its own NOTIFY.
    broadcast({ type: "invalidate", topics: ["presence"] });
    await vi.waitFor(() => expect(messages).toContainEqual({ type: "invalidate", topics: ["presence"] }));
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(messages.filter((message) => JSON.stringify(message).includes("presence"))).toHaveLength(1);
  });

  it("closes a socket that sends a message larger than the cap", async () => {
    const url = await startWsInstance();
    const { socket } = await connect(url);
    const closed = new Promise<number>((resolve) => socket.once("close", (code) => resolve(code)));
    socket.send("x".repeat(WS_MAX_PAYLOAD_BYTES + 1));
    expect(await closed).toBe(1009);
  });

  it("terminates a socket that stops answering pings and keeps one that answers", async () => {
    const url = await startWsInstance(100);
    const { socket: dead } = await connect(url, { autoPong: false });
    const { socket: live } = await connect(url);
    const deadClosed = new Promise<void>((resolve) => dead.once("close", () => resolve()));
    await deadClosed;
    expect(live.readyState).toBe(WebSocket.OPEN);
  });
});

/**
 * A local HTTP server standing in for the WhatsApp provider (GREEN-API).
 *
 * Every outbound HTTPS request the server makes, through `fetch` or through
 * `node:https`, is answered here instead of leaving the machine. Each method
 * (`sendFileByUpload`, `sendMessage`, `getChats`...) answers with the replies
 * the test queued for it, repeating the last one.
 */
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { vi } from "vitest";

import type { FactoryWorld } from "./rolledBackFactoryApp";

export interface ProviderCall {
  instance: string;
  method: string;
  body: string;
}
export interface ProviderReply {
  status?: number;
  body?: unknown;
}
export interface FakeGreenApi {
  calls: ProviderCall[];
  /** Replies for one provider method, used in order; the last one repeats. */
  reply(method: string, ...replies: ProviderReply[]): void;
  /** Names of the provider methods called so far. */
  methods(): string[];
}

export const ACCEPTED: ProviderReply = { body: { idMessage: "MSG-1" } };

export async function withFakeGreenApi<T>(work: (api: FakeGreenApi) => Promise<T>): Promise<T> {
  const calls: ProviderCall[] = [];
  const queued = new Map<string, ProviderReply[]>();
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const [, instance = "", method = ""] = String(req.url).split("/");
      calls.push({ instance: instance.replace("waInstance", ""), method, body: Buffer.concat(chunks).toString() });
      const replies = queued.get(method) ?? [ACCEPTED];
      const reply = (replies.length > 1 ? replies.shift() : replies[0]) ?? ACCEPTED;
      res.statusCode = reply.status ?? 200;
      res.setHeader("connection", "close");
      res.end(typeof reply.body === "string" ? reply.body : JSON.stringify(reply.body ?? {}));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("fake provider has no port");
  const { port } = address;

  const realFetch = globalThis.fetch;
  const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    return realFetch(`http://127.0.0.1:${port}${url.pathname}${url.search}`, init);
  });
  const socketSpy = vi
    .spyOn(https.globalAgent, "createConnection")
    .mockImplementation(() => net.connect(port, "127.0.0.1"));
  try {
    return await work({
      calls,
      reply: (method, ...replies) => void queued.set(method, replies),
      methods: () => calls.map((call) => call.method),
    });
  } finally {
    fetchSpy.mockRestore();
    socketSpy.mockRestore();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

/** Store WhatsApp credentials: row 1 is the main instance, row 2 the POS instance. */
export const connectWhatsApp = (w: FactoryWorld, id: 1 | 2 = 1, enabled = true) =>
  w.q(
    `INSERT INTO whatsapp_settings (id, instance_id, api_token, enabled) VALUES ($1, $2, $3, $4)
     ON CONFLICT (id) DO UPDATE SET instance_id = EXCLUDED.instance_id, api_token = EXCLUDED.api_token, enabled = EXCLUDED.enabled`,
    [id, `11000${id}`, `token-${id}`, enabled]
  );

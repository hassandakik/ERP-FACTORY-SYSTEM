/**
 * A stand-in for the WhatsApp provider. Uploads leave through node:https, so the
 * module's `request` is swapped for one that talks to a local HTTP server; the
 * journal is read with the global fetch, which is pointed at the same server.
 */
import http from "node:http";
import https from "node:https";
import { syncBuiltinESMExports } from "node:module";
import type { AddressInfo } from "node:net";
import { vi } from "vitest";

export interface GreenApiCall {
  method: string;
  path: string;
  body: string;
}
export interface GreenApiFake {
  calls: GreenApiCall[];
  reply: (method: string, answer: (body: string) => { status: number; body: unknown }) => void;
  close: () => Promise<void>;
}

export async function startGreenApiFake(): Promise<GreenApiFake> {
  const calls: GreenApiCall[] = [];
  const replies = new Map<string, (body: string) => { status: number; body: unknown }>();
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const path = req.url ?? "";
      const method = path.split("/")[2] ?? "";
      const body = Buffer.concat(chunks).toString("latin1");
      calls.push({ method, path, body });
      const answer = replies.get(method)?.(body) ?? { status: 404, body: { message: "no reply prepared" } };
      res.writeHead(answer.status, { "Content-Type": "application/json" });
      res.end(typeof answer.body === "string" ? answer.body : JSON.stringify(answer.body));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const realFetch = globalThis.fetch;
  const spy = vi
    .spyOn(https, "request")
    .mockImplementation(((url: URL, options: http.RequestOptions, done: (res: http.IncomingMessage) => void) =>
      http.request({ ...options, host: "127.0.0.1", port, path: url.pathname }, done)) as typeof https.request);
  syncBuiltinESMExports();
  vi.stubGlobal("fetch", (input: string | URL, init?: RequestInit) =>
    realFetch(`http://127.0.0.1:${port}${new URL(String(input)).pathname}`, init)
  );
  return {
    calls,
    reply: (method, answer) => void replies.set(method, answer),
    close: async () => {
      spy.mockRestore();
      syncBuiltinESMExports();
      vi.unstubAllGlobals();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

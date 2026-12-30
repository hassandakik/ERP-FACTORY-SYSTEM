/**
 * Full offline mode (Phase E): dispatches one request to the Express app in
 * this process, in the caller's async context, without a network socket. The
 * cloud replays a factory request made on a PC this way, so the live route runs
 * inside the replay's pinned transaction (server/lib/pinnedDbClient.ts).
 *
 * The request carries its session object directly (express-session leaves a
 * request that already has one alone), so nothing is written to the session
 * store.
 */
import { IncomingMessage, ServerResponse } from "node:http";
import { Socket } from "node:net";
import type { Express, Request, Response } from "express";

let replayApp: Express | null = null;

/** The application the replays go to (set where the app is created). */
export function setReplayApp(app: Express): void {
  replayApp = app;
}

export function getReplayApp(): Express | null {
  return replayApp;
}

export interface InjectedRequest {
  method: string;
  /** Path and query string. */
  url: string;
  headers: Record<string, string>;
  /** JSON text, or the bytes of a kept body with its own content type in `headers`. */
  body: string | Buffer;
  session: object;
}

export interface InjectedResponse {
  status: number;
  body: string;
}

type Callback = () => void;
type Chunk = string | Uint8Array;

function toBuffer(chunk: Chunk, encoding?: BufferEncoding): Buffer {
  return typeof chunk === "string" ? Buffer.from(chunk, encoding ?? "utf8") : Buffer.from(chunk);
}

export function injectRequest(app: Express, request: InjectedRequest): Promise<InjectedResponse> {
  const socket = new Socket();
  const req = new IncomingMessage(socket);
  const payload = typeof request.body === "string" ? Buffer.from(request.body, "utf8") : request.body;
  req.method = request.method;
  req.url = request.url;
  req.httpVersion = "1.1";
  req.headers = {
    "content-type": "application/json",
    ...Object.fromEntries(Object.entries(request.headers).map(([name, value]) => [name.toLowerCase(), value])),
    host: "offline-replay.local",
    "content-length": String(payload.length),
  };
  Object.assign(req, { session: request.session });
  // The whole body is here; without this Node reports it as cut off once it has been read (uploads fail).
  req.complete = true;
  req.push(payload);
  req.push(null);

  const res = new ServerResponse(req);
  return new Promise<InjectedResponse>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString("utf8") });
    };
    res.write = ((chunk: Chunk, encoding?: BufferEncoding | Callback, callback?: Callback) => {
      chunks.push(toBuffer(chunk, typeof encoding === "string" ? encoding : undefined));
      const cb = typeof encoding === "function" ? encoding : callback;
      cb?.();
      return true;
    }) as typeof res.write;
    res.end = ((chunk?: Chunk | Callback, encoding?: BufferEncoding | Callback, callback?: Callback) => {
      if (chunk !== undefined && chunk !== null && typeof chunk !== "function") {
        chunks.push(toBuffer(chunk, typeof encoding === "string" ? encoding : undefined));
      }
      const cb = [chunk, encoding, callback].find((value): value is Callback => typeof value === "function");
      finish();
      cb?.();
      return res;
    }) as typeof res.end;
    try {
      app(req as Request, res as Response, (error?: unknown) => {
        if (error) reject(error instanceof Error ? error : new Error(String(error)));
        else if (!done) {
          done = true;
          resolve({ status: 404, body: "" });
        }
      });
    } catch (error) {
      reject(error);
    }
  });
}

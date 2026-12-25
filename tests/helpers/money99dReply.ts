/** What an Express handler or error replier answers, called over HTTP on an app of its own. */
import express, { type Request, type RequestHandler, type Response } from "express";
import request from "supertest";

/** The status and body `reply` sends; a handler that calls `next` answers 299 "passed on". */
export async function repliedBy(
  reply: (req: Request, res: Response, next: Parameters<RequestHandler>[2]) => unknown,
  send: { method?: "get" | "post" | "delete"; url?: string; body?: object; session?: object } = {}
): Promise<{ status: number; body: Record<string, unknown> }> {
  const { method = "post", url = "/", body = {}, session = {} } = send;
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    Object.assign(req, { session });
    next();
  });
  app.use((req, res, next) => void reply(req, res, next));
  app.use((_req, res) => {
    res.status(299).json({ message: "passed on" });
  });
  const res = await request(app)[method](url).send(body);
  return { status: res.status, body: res.body };
}

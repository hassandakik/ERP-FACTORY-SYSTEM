/**
 * Full offline mode: some changes have an offline entry of their own (a voucher
 * edit, a customer edit), checked against the record as the PC saw it. A shape
 * that entry cannot carry is refused inside the route's transaction, which
 * rolls back; the same request is then made once more, recorded with every row
 * it changes (factoryRequestCapture.ts).
 */
import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import type { FactoryOfflineMatch } from "../factoryReplay/factoryOfflineRoutes";
import { injectRequest } from "../factoryReplay/injectRequest";
import { logger } from "../../lib/logger";

const NOT_SUPPORTED = "OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED";
const HEADER = "x-pc-record-as-request";
/** Known only to this process, so no caller can ask for it. */
const TOKEN = randomUUID();

export const asksToBeRecorded = (req: Request) => req.get(HEADER) === TOKEN;

async function repeat(req: Request, res: Response) {
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(req.headers)) {
    if (typeof value === "string" && name !== "transfer-encoding") headers[name] = value;
  }
  const answer = await injectRequest(req.app as Parameters<typeof injectRequest>[0], {
    method: req.method,
    url: req.originalUrl,
    headers: { ...headers, "content-type": "application/json", [HEADER]: TOKEN },
    body: JSON.stringify(req.body ?? {}),
    session: req.session,
  });
  res.status(answer.status).type("application/json").send(answer.body);
}

/** Watches the route's answer; `release` gives back the entry lock before the request is made again. */
export function recordWhenRefused(
  req: Request,
  res: Response,
  match: FactoryOfflineMatch | null,
  release: () => Promise<void>
): void {
  if (!match || req.is("multipart/form-data")) return;
  const json = res.json.bind(res);
  res.json = (payload: unknown) => {
    const code = (payload as { code?: unknown } | null)?.code;
    if (res.statusCode !== 423 || code !== NOT_SUPPORTED) return json(payload);
    res.json = json;
    release()
      .then(() => repeat(req, res))
      .catch((error: unknown) => {
        logger.error("[pc-local] refused entry not recorded as a request", { error: String(error) });
        if (!res.headersSent) res.status(423).json({ code: NOT_SUPPORTED });
      });
    return res;
  };
}

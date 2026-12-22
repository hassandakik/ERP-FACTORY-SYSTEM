import type { Express, Request, Response } from "express";

import { broadcast } from "../wsServer";
import {
  classifyRealtimeWrite,
  isSessionScopedWrite,
  shouldEmitWriteInvalidation,
} from "../../shared/realtimeInvalidation";
import { runWithRealtimeWriteScope } from "../lib/realtimeWriteScope";
import { resolveActiveCompanyId } from "./helpers/resolveActiveCompanyId";

/**
 * After every successful write, broadcast a tenant-scoped realtime invalidation
 * so other tabs/devices refetch. The write/no-write decision and the topics are
 * owned by the shared classifier; this middleware only wires it to responses.
 *
 * A write with no company (login, logout, account settings) must not become an
 * unscoped broadcast: that wakes every connected browser of every tenant, and
 * a topic-less message makes each of them refetch everything. It goes to the
 * acting user's own sockets, or nowhere when there is no user.
 *
 * A company switch changes only the caller's own session, so it goes to that
 * user's sockets whatever company the session had before or after.
 *
 * An intercompany write also changes the other company's books in the same
 * transaction; the posting code records those companies
 * (`noteRealtimeCompanyWrite`) and each of them gets the same invalidation.
 */

/**
 * A company switch (`isSessionScopedWrite`) gets its own finish handler: it
 * notifies only the acting user's sockets, whatever company the session had
 * before or after, and never the company's other users.
 */
function sessionScopedFinishHandler(
  url: string,
  req: Request,
  res: Response,
  invalidation: ReturnType<typeof classifyRealtimeWrite>
): (() => void) | null {
  if (!isSessionScopedWrite(url)) return null;
  return () => {
    if (res.statusCode < 200 || res.statusCode >= 300) return;
    if (req.session?.userId == null) return;
    broadcast(
      { type: "invalidate", ...invalidation },
      { userIds: [String(req.session.userId)], excludeRealtimeClientId: null }
    );
  };
}

export function registerWriteInvalidationSignal(app: Pick<Express, "use">): void {
  app.use((req, res, next) => {
    const url = req.originalUrl || req.url;
    if (!shouldEmitWriteInvalidation(req.method, url)) {
      next();
      return;
    }
    const requestCompanyId = resolveActiveCompanyId(req);
    const invalidation = classifyRealtimeWrite(url, req.body);
    const writtenCompanyIds = new Set<number>();
    const onFinish = () => {
      if (res.statusCode < 200 || res.statusCode >= 300) return;
      // Login sets the company only while the request runs.
      const companyId = requestCompanyId ?? (req.session ? resolveActiveCompanyId(req) : null);
      const userId = req.session?.userId != null ? String(req.session.userId) : null;
      if (companyId === null && userId === null) return;
      const requestPath = url.split("?", 1)[0];
      // A single loading-bale scan returns a compact patch that the calling
      // tab applies to its order/capacity cache immediately. Do not make
      // that exact tab download the same Factory state again via its WS
      // echo; every other tab/device still receives the invalidation.
      const suppressOriginEcho =
        req.method === "POST" && /^\/api\/factory\/customer-orders\/\d+\/bales$/.test(requestPath);
      const rawRealtimeClientId = req.headers["x-realtime-client-id"];
      const realtimeClientId =
        suppressOriginEcho && typeof rawRealtimeClientId === "string" ? rawRealtimeClientId.trim().slice(0, 128) : null;
      broadcast(
        { type: "invalidate", ...invalidation },
        companyId === null
          ? { userIds: [userId as string], excludeRealtimeClientId: realtimeClientId || null }
          : { companyId, excludeRealtimeClientId: realtimeClientId || null }
      );
      for (const otherCompanyId of writtenCompanyIds) {
        if (otherCompanyId !== companyId)
          broadcast({ type: "invalidate", ...invalidation }, { companyId: otherCompanyId });
      }
    };
    res.on("finish", sessionScopedFinishHandler(url, req, res, invalidation) ?? onFinish);
    runWithRealtimeWriteScope(writtenCompanyIds, () => next());
  });
}

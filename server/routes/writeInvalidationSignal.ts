import type { Express } from "express";

import { broadcast } from "../wsServer";
import { classifyRealtimeWrite, shouldEmitWriteInvalidation } from "../../shared/realtimeInvalidation";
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
 */
export function registerWriteInvalidationSignal(app: Express): void {
  app.use((req, res, next) => {
    const url = req.originalUrl || req.url;
    if (shouldEmitWriteInvalidation(req.method, url)) {
      const requestCompanyId = resolveActiveCompanyId(req);
      const invalidation = classifyRealtimeWrite(url, req.body);
      res.on("finish", () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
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
            suppressOriginEcho && typeof rawRealtimeClientId === "string"
              ? rawRealtimeClientId.trim().slice(0, 128)
              : null;
          broadcast(
            { type: "invalidate", ...invalidation },
            companyId === null
              ? { userIds: [userId as string], excludeRealtimeClientId: realtimeClientId || null }
              : { companyId, excludeRealtimeClientId: realtimeClientId || null }
          );
        }
      });
    }
    next();
  });
}

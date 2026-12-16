// Extracted from ./wsServer.ts
import type { RequestHandler } from "express";
import { logger } from "./lib/logger";
import { normalizeBroadcastCompanyIds, normalizeBroadcastUserId } from "./lib/broadcastScope";
import {
  cleanSessionText,
  type SessionResolution,
  type SessionResolver,
  type SessionUpgradeRequest,
} from "./wsServerHelpers";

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

export function sessionCompanyResolver(sessionMiddleware: RequestHandler): SessionResolver {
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

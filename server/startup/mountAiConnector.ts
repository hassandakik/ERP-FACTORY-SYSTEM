import express, { type Express, type NextFunction, type Request, type RequestHandler, type Response } from "express";
import rateLimit from "express-rate-limit";
import { hasValidLogin } from "../auth";
import { readFactoryEdgeConfiguration } from "../edge/edgeRuntimePolicy.mjs";
import { logger } from "../lib/logger";
import { pcLocalReadOnly } from "../offline/pcLocal/localReadOnlyGuard";
import { clientAddressRateLimitKey } from "../security/clientAddress";
import { dropProxyHeaders, pageHeaders } from "../services/hmdConnector/connectorHttp";
import { mayConnectAssistant } from "../services/hmdConnector/live/connectorPeople";
import { currentConnector } from "../services/hmdConnector/live/currentConnector";
import type { LiveConnector } from "../services/hmdConnector/live/liveHost";
import { noticePage, type NoticeName } from "../services/hmdConnector/live/livePages";
import { readConnectorSwitch } from "../services/hmdConnector/live/liveSwitch";

const CONSENT = "/oauth/authorize";
/** An AI service looks for these first. They must never answer with the ERP's own page. */
const DISCOVERY = /^\/\.well-known\/(?:oauth-|openid-configuration)/;
const LONGEST_REQUEST = 4096;

function perMinute(limit: number, failedOnly = false) {
  return rateLimit({
    windowMs: 60_000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: clientAddressRateLimitKey,
    skipSuccessfulRequests: failedOnly,
  });
}

function notice(req: Request, res: Response, status: number, name: NoticeName) {
  pageHeaders(req, res, () => res.status(status).type("html").send(noticePage(req, name)));
}

/** An AI service reads the code; no person sees it. */
function refuse(res: Response, status: number, code: string): void {
  res.status(status).set("Cache-Control", "no-store").json({ error: code });
}

/** Asks for the ERP sign-in first, and tells a person who cannot connect why, before the consent page. */
async function beforeConsent(req: Request, res: Response, next: NextFunction) {
  const userId = req.session.userId;
  const signedIn = !!userId && req.session.hmdPersonalLogin === userId && (await hasValidLogin(req));
  if (req.method !== "GET") return signedIn ? next() : res.sendStatus(403);
  if (!signedIn) {
    if (req.originalUrl.length > LONGEST_REQUEST) return res.sendStatus(400);
    return res.redirect(303, "/login?next=" + encodeURIComponent(req.originalUrl));
  }
  if (!(await readConnectorSwitch()).enabled) return notice(req, res, 503, "AI_CONNECTOR_SWITCHED_OFF");
  if (!(await mayConnectAssistant(userId))) return notice(req, res, 403, "AI_CONNECTOR_NOT_NAMED");
  return next();
}

function connectorRouter(connector: LiveConnector, session: RequestHandler) {
  const router = express.Router({ caseSensitive: true, strict: true });
  router.use(CONSENT, perMinute(30), session, beforeConsent);
  // Guessed credentials: the connector itself limits everyone else.
  router.use(perMinute(60, true), dropProxyHeaders, (req, res) => connector.handler(req, res));
  router.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(error);
    logger.error("[AiConnector] Request failed", { error });
    refuse(res, 500, "internal_error");
  });
  return router;
}

/**
 * Opens the AI connector's own addresses on the live ERP. Call it before any
 * body parser: the connector reads and limits the request body itself. The
 * office's local server and a PC's offline copy never offer it. Returns the
 * session middleware, which the rest of the ERP mounts after its parsers.
 */
export function mountAiConnector(app: Express, session: RequestHandler): RequestHandler {
  if (!pcLocalReadOnly() && readFactoryEdgeConfiguration().mode === "cloud") mountPaths(app, session);
  return session;
}

function mountPaths(app: Express, session: RequestHandler): void {
  const state = currentConnector();
  if (state.status === "no-address") return;
  const router: RequestHandler =
    state.status === "ready"
      ? connectorRouter(state.connector, session)
      : (_req, res) => refuse(res, 503, "connector_disabled");
  const paths = new Set([
    "/mcp",
    CONSENT,
    "/oauth/token",
    "/oauth/revoke",
    "/.well-known/oauth-protected-resource",
    "/.well-known/oauth-protected-resource/mcp",
    "/.well-known/oauth-authorization-server",
  ]);
  app.use((req, res, next) => {
    if (paths.has(req.path)) return router(req, res, next);
    return DISCOVERY.test(req.path) ? refuse(res, 404, "not_found") : next();
  });
}

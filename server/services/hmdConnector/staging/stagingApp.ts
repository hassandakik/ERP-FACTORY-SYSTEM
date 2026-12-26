import { randomBytes } from "node:crypto";
import express, { type NextFunction, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import session from "express-session";
import { eq } from "drizzle-orm";
import { users } from "@shared/schema";
import { db } from "../../../db";
import { logger } from "../../../lib/logger";
import { verifyLoginPassword } from "../../../routes/helpers/passwordHelpers";
import { clientAddressRateLimitKey } from "../../../security/clientAddress";
import type { IsolatedGrant } from "../isolatedIdentity";
import { createPilot } from "../isolatedRollout";
import manifest from "../hmd-isolated-erp-reads.json";
import type { StagingConfig } from "./stagingConfig";
import { allowBrowserConsent, dropProxyHeaders, pageHeaders } from "./stagingHttp";
import { homePage, signInPage } from "./stagingPages";
import { STAGING_ADMIN, STAGING_STAFF } from "./stagingAccounts";

declare module "express-session" {
  interface SessionData {
    /** Consent request to reopen after signing in to the connector test service. */
    hmdStagingReturnTo?: string;
  }
}

const SESSION_MS = 30 * 60 * 1000;
const HOME = "/staging";
const SIGN_IN = "/staging/sign-in";
type Pilot = ReturnType<typeof createPilot>;

/** Every ERP page read that is a plain view. Exports, previews and writes stay out. */
export const stagingOperations = Object.freeze(
  manifest.bindings.filter((b) => b.action === "view").map((b) => "phase5." + b.name)
);

export function stagingGrants(companyId: number): IsolatedGrant[] {
  return [
    { companyId, employeeId: STAGING_ADMIN.id, operations: [], manageEnrollment: true },
    { companyId, employeeId: STAGING_STAFF.id, operations: stagingOperations },
  ];
}

function limiter(windowMs: number, limit: number) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: clientAddressRateLimitKey,
  });
}

function sessions() {
  // Held in memory on purpose: a restart signs everyone out of the test service.
  return session({
    name: "hmd_staging",
    secret: randomBytes(32).toString("hex"),
    resave: false,
    saveUninitialized: false,
    cookie: { secure: true, httpOnly: true, sameSite: "lax", maxAge: SESSION_MS, path: "/" },
  });
}

const regenerate = (req: Request) =>
  new Promise<void>((resolve, reject) => req.session.regenerate((error) => (error ? reject(error) : resolve())));
const save = (req: Request) =>
  new Promise<void>((resolve, reject) => req.session.save((error) => (error ? reject(error) : resolve())));

async function signIn(req: Request, res: Response) {
  const { username, password } = req.body as Record<string, unknown>;
  const account = [STAGING_ADMIN, STAGING_STAFF].find((entry) => entry.username === username);
  const [user] = account ? await db.select().from(users).where(eq(users.id, account.id)).limit(1) : [];
  const accepted = await verifyLoginPassword(typeof password === "string" ? password : "", user?.password);
  if (!accepted || !user?.active) {
    res.status(401).send(signInPage("The username or password is not correct."));
    return;
  }
  const returnTo = user.id === STAGING_STAFF.id ? req.session.hmdStagingReturnTo : undefined;
  await regenerate(req);
  req.session.userId = user.id;
  req.session.username = user.username;
  req.session.hmdPersonalLogin = user.id;
  req.session.loginAt = new Date().toISOString();
  req.session.csrfToken = randomBytes(32).toString("hex");
  await save(req);
  res.redirect(303, returnTo ?? HOME);
}

/** Consent needs the test staff account. Anyone else signs in first and then comes back. */
async function requireStaffForConsent(req: Request, res: Response, next: NextFunction) {
  if (req.method !== "GET" || req.session.userId === STAGING_STAFF.id) return next();
  req.session.hmdStagingReturnTo = req.originalUrl;
  await save(req);
  res.redirect(303, SIGN_IN);
}

function managementRoutes(config: StagingConfig, companyId: number, pilot: Pilot) {
  const router = express.Router();
  const home = (req: Request, res: Response, notice?: string) =>
    res.send(
      homePage({
        username: req.session.username ?? "",
        isAdmin: req.session.userId === STAGING_ADMIN.id,
        csrfToken: req.session.csrfToken ?? "",
        companyId,
        toolCount: pilot.toolCount,
        mcpAddress: config.issuer + "/mcp",
        stopped: pilot.snapshot().stopped !== null,
        notice,
      })
    );
  const sameOrigin = (req: Request, res: Response, next: NextFunction) =>
    req.method === "GET" || req.headers.origin === config.issuer ? next() : res.sendStatus(403);
  const signedIn = (req: Request, res: Response, next: NextFunction) => {
    if (!req.session.userId) return res.redirect(303, SIGN_IN);
    return req.method === "GET" || (!!req.session.csrfToken && req.body?.csrf === req.session.csrfToken)
      ? next()
      : res.sendStatus(403);
  };
  const adminOnly = (req: Request, res: Response, next: NextFunction) =>
    req.session.userId === STAGING_ADMIN.id ? next() : res.sendStatus(403);

  router.use(pageHeaders, sameOrigin, express.urlencoded({ extended: false, limit: "4kb", parameterLimit: 8 }));
  router.get("/sign-in", (_req, res) => res.send(signInPage()));
  router.post("/sign-in", limiter(15 * 60 * 1000, 10), signIn);
  router.use(signedIn);
  router.get("/", (req, res) => home(req, res));
  router.post("/sign-out", (req, res) => req.session.destroy(() => res.redirect(303, SIGN_IN)));
  router.post("/enrollment", adminOnly, async (req, res) => {
    const enabled = req.body.enabled === "true";
    // The connector checks the exact change and its own CSRF header again.
    req.headers["x-csrf-token"] = req.body.csrf;
    req.body = { employeeId: STAGING_STAFF.id, enabled };
    await pilot.administration.setEnrollment(req, STAGING_STAFF.id, enabled);
    logger.info("[connector-staging] access changed", { enabled });
    home(req, res, enabled ? "Access is on." : "Access is off.");
  });
  router.post("/stop", adminOnly, (req, res) => {
    pilot.stop("operator");
    logger.warn("[connector-staging] stopped by the administrator", pilot.snapshot());
    home(req, res, "The connector is stopped. Restart the service to use it again.");
  });
  return router;
}

/** The whole hosted test service. It shares no route or listener with the live ERP server. */
export function createStagingApp(config: StagingConfig, companyId: number) {
  const pilot = createPilot(
    {
      environment: "isolated",
      productionEnabled: false,
      issuer: config.issuer,
      clients: config.clients,
      grants: stagingGrants(companyId),
      enabled: () => true,
    },
    "observe"
  );
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.get("/healthz", (_req, res) => {
    res.set("Cache-Control", "no-store").json({ status: "ok", readOnly: true, tools: pilot.toolCount });
  });
  app.use(limiter(60 * 1000, 300));
  app.use(sessions());
  app.get("/", (_req, res) => res.redirect(303, HOME));
  app.use(HOME, managementRoutes(config, companyId, pilot));
  app.use("/oauth/authorize", requireStaffForConsent, allowBrowserConsent);
  app.use(dropProxyHeaders, (req, res, next) => pilot.handler(req, res, next));
  app.use((_req, res) => res.sendStatus(404));
  app.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(error);
    logger.warn("[connector-staging] request refused", { error });
    res.sendStatus(403);
  });
  return { app, close: () => pilot.close() };
}

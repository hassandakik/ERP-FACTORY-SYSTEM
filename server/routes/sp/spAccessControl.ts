import { sensitiveActionKey } from "./spSensitiveAction";
import { getErrorDetails } from "@shared/errorUtils";
import { releaseDebtEnglish } from "../../i18n/finalCloseoutEnglish";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { sql } from "drizzle-orm";
import { requireAuth } from "../../auth";
import { db } from "../../db";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { requireSpCompany } from "./spHelpers";
import { resultRows } from "../../lib/queryResult";

export const SP_PERMISSIONS = [
  "sp_view",
  "sp_sales_create",
  "sp_sales_reverse",
  "sp_container_manage",
  "sp_offload",
  "sp_offload_reverse",
  "sp_owner_withdrawal",
  "sp_opening_stock",
  "sp_reports",
  "sp_setup",
  "sp_migration",
] as const;

type SpPermission = (typeof SP_PERMISSIONS)[number];

const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

const ROLE_DEFAULTS: Record<string, readonly SpPermission[]> = {
  Developer: SP_PERMISSIONS,
  Admin: SP_PERMISSIONS,
  Owner: [
    "sp_view",
    "sp_sales_create",
    "sp_container_manage",
    "sp_offload",
    "sp_owner_withdrawal",
    "sp_opening_stock",
    "sp_reports",
  ],
  Manager: ["sp_view", "sp_sales_create", "sp_container_manage", "sp_offload", "sp_reports"],
  POS: ["sp_view", "sp_sales_create"],
  "View Only": ["sp_view", "sp_reports"],
  "Create Only": ["sp_view", "sp_reports"],
};

/**
 * Exported so the classification can be asserted behaviourally. Ordering here
 * is load-bearing — several Golden Coast paths would be claimed by the generic
 * rules below them — and a string match on this file's source would not prove
 * which rule actually wins.
 */
export function classifyPermission(req: Pick<Request, "path" | "method">): SpPermission {
  const path = req.path;
  const method = req.method.toUpperCase();
  if (
    path.includes("migration") ||
    path.includes("cutover") ||
    path.includes("final-verification") ||
    path.startsWith("/production/")
  )
    return "sp_migration";
  if (path.includes("setup")) return "sp_setup";
  if (path.includes("opening-stock")) return "sp_opening_stock";
  if (path === "/golden-coast/phase9/hassan-savings-withdrawal" && method === "POST") return "sp_owner_withdrawal";
  // Settling GC Sales Cash from equity moves partner capital, so it must be
  // classified before the generic sales rule below: the path contains "sales",
  // which would otherwise grant it to any sales-entry user via sp_sales_create.
  if (path === "/golden-coast/equity-sales-cash-settlement" && method === "POST") return "sp_owner_withdrawal";
  const resolveExportResult = resolveExport(path, method);
  if (resolveExportResult !== undefined) return resolveExportResult;
  if ((path === "/offload" || path === "/golden-coast/phase8/offload") && method === "POST") return "sp_offload";
  if (path.includes("container") && method !== "GET") return "sp_container_manage";
  if ((path.includes("sales") || path.includes("sale")) && method !== "GET") return "sp_sales_create";
  return remainingPathPermission(method);
}

/**
 * Every other write (prepaid charges, item code aliases) changes the books or
 * the stock mapping, so read access alone must never be enough for it.
 */
function remainingPathPermission(method: string): SpPermission {
  return READ_METHODS.has(method) ? "sp_view" : "sp_container_manage";
}

/**
 * Migration writes whose handler already demands its own exact, action-specific
 * phrase in `confirmation`. The gate asks for that same phrase (plus the reason
 * and idempotency key) instead of "RUN SP MIGRATION": the body has only one
 * confirmation field, so two different phrases could never both be satisfied.
 */
const MIGRATION_HANDLER_CONFIRMATIONS: Record<string, string> = {
  "/migration/cutover/prepare": "PREPARE CUTOVER",
  "/migration/cutover/finalize": "FINALIZE CUTOVER",
  "/migration/cutover/rollback": "ROLLBACK CUTOVER",
  "/migration/cutover/cancel": "CANCEL CUTOVER",
  "/migration/cutover/release-target-hold": "RELEASE TARGET HOLD",
  "/migration/gc-sales-readonly": "MIGRATE",
  "/migration/gc-containers": "MIGRATE",
  "/migration/gc-stock-master": "MIGRATE",
  "/migration/gc-stock-opening": "MIGRATE",
  "/migration/rollback": "ROLLBACK",
};

export function migrationHandlerConfirmation(req: Pick<Request, "path" | "method" | "body">): string | null {
  if (req.method.toUpperCase() !== "POST") return null;
  if (req.path === "/migration/cutover") {
    const action = String(req.body?.action ?? "");
    return MIGRATION_HANDLER_CONFIRMATIONS[`/migration/cutover/${action}`] ?? null;
  }
  return MIGRATION_HANDLER_CONFIRMATIONS[req.path] ?? null;
}

function sensitiveRequirement(req: Request): { confirmation: string; requireReason: boolean } | null {
  const path = req.path;
  const handlerConfirmation = migrationHandlerConfirmation(req);
  if (handlerConfirmation) return { confirmation: handlerConfirmation, requireReason: true };
  if (path === "/production/evidence" && req.method === "POST")
    return { confirmation: "RECORD SP PRODUCTION EVIDENCE", requireReason: true };
  if (path === "/production/close-rollback-window" && req.method === "POST")
    return { confirmation: "CLOSE SP ROLLBACK WINDOW", requireReason: true };
  if (path.includes("/sales/") && path.endsWith("/reverse"))
    return { confirmation: "REVERSE SP SALE", requireReason: true };
  if (path.includes("/containers/") && path.endsWith("/cancel"))
    return { confirmation: "CANCEL SP CONTAINER", requireReason: true };
  if (path.includes("offload") && path.endsWith("/reverse"))
    return { confirmation: "REVERSE SP OFFLOAD", requireReason: true };
  if (path.includes("opening-stock") && req.method !== "GET")
    return { confirmation: "POST SP OPENING STOCK", requireReason: true };
  return resolveGoldenCoast(path, req);
}

function sanitizedBody(body: unknown): unknown {
  if (!body || typeof body !== "object") return null;
  const copy = { ...(body as Record<string, unknown>) };
  for (const key of Object.keys(copy)) {
    if (/password|secret|token/i.test(key)) copy[key] = "[REDACTED]";
  }
  return copy;
}

async function hasPermission(
  companyId: number,
  userId: string,
  role: string,
  permission: SpPermission
): Promise<boolean> {
  const result = await db.execute(sql`
    SELECT enabled
    FROM sp_permission_grants
    WHERE company_id = ${companyId} AND user_id = ${userId} AND permission = ${permission}
    LIMIT 1
  `);
  const row = (resultRows(result) ?? [])[0];
  if (row) return row.enabled === true;
  return (ROLE_DEFAULTS[role] ?? []).includes(permission);
}

async function enforceSpAccess(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const companyId = await requireSpCompany(req, res);
    if (!companyId) return;

    const { userId, role, permission } = actorPermission(req);
    if (!userId || !(await hasPermission(companyId, userId, role, permission))) {
      await db.execute(sql`
        INSERT INTO sp_audit_events(company_id, user_id, username, role, permission, action, method, path, status_code, request_body)
        VALUES (${companyId}, ${userId || null}, ${req.session.username ?? null}, ${role || null}, ${permission}, 'ACCESS_DENIED', ${req.method}, ${req.originalUrl}, 403, ${req.path === "/golden-coast/profit-correction" ? JSON.stringify({ developerCorrection: true }) : JSON.stringify(sanitizedBody(req.body))}::jsonb)
      `);
      res.status(403).json({
        code: "SP_PERMISSION_DENIED",
        message: releaseDebtEnglish(`Missing Supplier Partner permission: ${permission}`),
      });
      return;
    }

    const { reason, sensitive, confirmation } = readConfirmation(req);
    // Correction value/reason are stored in the Developer-only correction audit,
    // not copied into the broadly accessible Supplier Partner activity feed.
    const isPrivateProfitCorrection = req.path === "/golden-coast/profit-correction";
    const safeRequestBody = isPrivateProfitCorrection ? { developerCorrection: true } : sanitizedBody(req.body);
    const auditReason = isPrivateProfitCorrection ? null : reason;
    let idempotencyKey: string | null = null;
    if (sensitive) {
      idempotencyKey = sensitiveActionKey(req, res, { sensitive, reason, confirmation });
      if (!idempotencyKey) return;
      if (!(await reserveRequestKey(req, res, { companyId, userId, permission, idempotencyKey }))) return;
    }

    res.once("finish", () => {
      void db
        .execute(
          sql`
        INSERT INTO sp_audit_events(
          company_id, user_id, username, role, permission, action, method, path, entity_id,
          reason, confirmation, idempotency_key, status_code, request_body
        ) VALUES (
          ${companyId}, ${userId}, ${req.session.username ?? null}, ${role}, ${permission},
          ${req.method === "GET" ? "READ" : "WRITE"}, ${req.method}, ${req.originalUrl},
          ${req.params?.id ?? req.body?.id ?? req.body?.containerId ?? req.body?.cutoverId ?? null}, ${auditReason},
          ${confirmation || null}, ${idempotencyKey}, ${res.statusCode}, ${JSON.stringify(safeRequestBody)}::jsonb
        )
      `
        )
        .catch((error) => logger.error("SP audit event write failed", { error }));
      if (sensitive && res.statusCode >= 400 && idempotencyKey) {
        void db
          .execute(
            sql`
          DELETE FROM sp_idempotency_keys
          WHERE company_id = ${companyId} AND user_id = ${userId}
            AND permission = ${permission} AND idempotency_key = ${idempotencyKey}
        `
          )
          .catch((error) => logger.error("SP idempotency rollback failed", { error }));
      }
    });

    next();
  } catch (error: unknown) {
    sendHttpError(res, error);
  }
}

/** The part of an Express app the access-control registrar uses: mounting middleware on a path. */
export interface SpMiddlewareMount {
  use(path: string, ...handlers: RequestHandler[]): unknown;
}

export function registerSpAccessControl(app: SpMiddlewareMount): void {
  app.use("/api/sp", requireAuth, (req, res, next) => {
    void enforceSpAccess(req, res, next);
  });
}

/** Finalising a profit split changes the books, so seeing the reports is not enough for it. */
function profitSplitPermission(method: string): SpPermission {
  return READ_METHODS.has(method) ? "sp_reports" : remainingPathPermission(method);
}

function resolveExport(path: string, method: string) {
  if (path.includes("profit-splits")) return profitSplitPermission(method);
  if (
    path.includes("/report/") ||
    path.includes("/export") ||
    path.includes("reconciliation") ||
    path.includes("profit-correction")
  )
    return "sp_reports";
  if (path.includes("/sales/") && path.endsWith("/reverse")) return "sp_sales_reverse";
  if (path.includes("offload") && path.endsWith("/reverse")) return "sp_offload_reverse";
}

function resolveGoldenCoast(path: string, req: Request) {
  if (path === "/golden-coast/profit-correction" && req.method === "POST")
    return { confirmation: "ADJUST SP PROFIT", requireReason: true };
  if (path.includes("profit-splits") && req.method === "POST")
    return { confirmation: "FINALIZE SP PROFIT SPLIT", requireReason: true };
  if ((path.includes("migration") || path.includes("cutover")) && req.method !== "GET")
    return { confirmation: "RUN SP MIGRATION", requireReason: true };
  if (path.includes("setup") && req.method !== "GET") return { confirmation: "CHANGE SP SETUP", requireReason: true };
  return null;
}

function actorPermission(req: Request) {
  const permission = classifyPermission(req);
  const userId = String(req.user?.id ?? req.session.userId ?? "");
  const role = String(req.user?.role ?? req.session.currentRole ?? "");
  return { userId, role, permission };
}

function readConfirmation(req: Request) {
  const sensitive = sensitiveRequirement(req);
  const reason = String(req.body?.reason ?? "").trim();
  const confirmation = String(req.body?.confirmation ?? "").trim();
  return { reason, sensitive, confirmation };
}

async function reserveRequestKey(
  req: Request,
  res: Response,
  key: { companyId: number; userId: string; permission: SpPermission; idempotencyKey: string }
) {
  const { companyId, userId, permission, idempotencyKey } = key;
  try {
    await db.execute(sql`
      INSERT INTO sp_idempotency_keys(company_id, user_id, permission, idempotency_key, method, path)
      VALUES (${companyId}, ${userId}, ${permission}, ${idempotencyKey}, ${req.method}, ${req.originalUrl})
    `);
  } catch (error) {
    if (getErrorDetails(error).code === "23505") {
      res.status(409).json({
        code: "SP_DUPLICATE_REQUEST",
        message: releaseDebtEnglish("This sensitive request has already been submitted."),
      });
      return false;
    }
    throw error;
  }
  return true;
}

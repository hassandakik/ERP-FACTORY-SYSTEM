import { punctuationInsensitiveSearch } from "../lib/searchNormalization";
import type { Express } from "express";
import { and, eq, gte, lte, or } from "drizzle-orm";
import { auditLog } from "@shared/schema";
import { requireAuth } from "../auth";

import { sendHttpError } from "../lib/httpHandlers";
import { logger } from "../lib/logger";
import { requireActionAccess } from "../lib/permissionMiddleware";
import { getSessionCompanyId } from "../lib/requestContext";
import { defined } from "@shared/defined";
import { loadRemoteSupportAuditPage } from "../services/loadRemoteSupportAuditPage";

const auditPermission = requireActionAccess("remote_support_audit");
const MAX_PAGE_SIZE = 100;

function safeDate(value: unknown, endOfDay = false): Date | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  if (endOfDay) date.setHours(23, 59, 59, 999);
  return date;
}

export function registerRemoteSupportAuditRoutes(app: Express): void {
  app.get("/api/screen-feed/control/audit", requireAuth, auditPermission, async (req, res) => {
    try {
      const companyId = getSessionCompanyId(req);
      const requestedLimit = Number.parseInt(String(req.query.limit ?? "50"), 10);
      const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Number.isFinite(requestedLimit) ? requestedLimit : 50));
      const requestedPage = Number.parseInt(String(req.query.page ?? "1"), 10);
      const page = Math.max(1, Number.isFinite(requestedPage) ? requestedPage : 1);
      const from = safeDate(req.query.from);
      const to = safeDate(req.query.to, true);
      const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 120) : "";
      const conditions = [
        eq(auditLog.companyId, companyId),
        eq(auditLog.tableName, "remote_support_sessions"),
        ...(from ? [gte(auditLog.createdAt, from)] : []),
        ...(to ? [lte(auditLog.createdAt, to)] : []),
        ...(search
          ? [
              defined(
                or(
                  punctuationInsensitiveSearch(auditLog.username, search),
                  punctuationInsensitiveSearch(auditLog.action, search),
                  punctuationInsensitiveSearch(auditLog.recordIdentifier, search)
                ),
                "search filter"
              ),
            ]
          : []),
      ];
      const whereClause = and(...conditions);
      const { logs, total } = await loadRemoteSupportAuditPage({ whereClause, pageSize, page });
      res.setHeader("Cache-Control", "no-store");
      res.json({
        logs,
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
        knownModules: ["remote_support_sessions"],
      });
    } catch (error) {
      logger.error("[RemoteSupport] failed to fetch permanent audit history", { error });
      sendHttpError(res, error);
    }
  });
}

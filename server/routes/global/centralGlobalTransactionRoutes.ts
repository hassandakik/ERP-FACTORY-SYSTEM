import { isRoleIn, MANAGEMENT_ROLES } from "@shared/roleGroups";
import type { Express, RequestHandler } from "express";
import { and, eq, inArray, isNull, or } from "drizzle-orm";
import { companies, vouchers } from "@shared/schema";
import { db } from "../../db";
import { logger } from "../../lib/logger";
import { requireNonPOS } from "../../auth";
import { resolveAllowedGlobalCompanyIds } from "../../services/security/globalCompanyScopeService";
import { getGlobalDaybookFeed } from "./globalDaybookFeed";
import { getSessionRole, getSessionUserId } from "../../lib/requestContext";
import { globalJournalColumnContract } from "@shared/globalJournalColumnHeaders";
import { parseFacetRequest } from "../../lib/columnHeaderSql";
import { sendHttpError } from "../../lib/httpHandlers";

/** Header rules and an optional facet request; null when either is malformed. */
function parseJournalHeaderRequest(query: Record<string, unknown>) {
  const headers = globalJournalColumnContract.parse(query.headerFilters);
  const facet = parseFacetRequest(query, globalJournalColumnContract.isField);
  if (!headers || facet === "invalid") return null;
  return { headers, facet: facet ?? undefined };
}

function emptyResult(page: number, facet: boolean) {
  if (facet) return { values: [], nextOffset: null };
  return { vouchers: [], total: 0, page, totalPages: 0, summary: [], companies: [] };
}

/** The caller's authorized companies for the feed, and the requested subset; null when empty. */
async function resolveJournalCompanies(
  userId: string,
  role: string,
  includeFactory: boolean,
  companyIdsParam: string | undefined
): Promise<{ allowedCompanyIds: number[]; targetCompanyIds: number[] } | null> {
  let allowedCompanyIds = await resolveAllowedGlobalCompanyIds(userId, role);
  if (allowedCompanyIds.length === 0) return null;

  if (!includeFactory) {
    const rows = await db
      .select({ id: companies.id })
      .from(companies)
      .where(
        and(
          inArray(companies.id, allowedCompanyIds),
          or(
            eq(companies.companyType, "erp"),
            eq(companies.companyType, "properties"),
            eq(companies.companyType, "supplier_partner")
          )
        )
      );
    allowedCompanyIds = rows.map((row) => row.id);
    if (allowedCompanyIds.length === 0) return null;
  }

  let targetCompanyIds = allowedCompanyIds;
  if (companyIdsParam && companyIdsParam !== "all") {
    const requested = companyIdsParam
      .split(",")
      .map((value) => Number.parseInt(value, 10))
      .filter((value) => Number.isSafeInteger(value) && value > 0);
    targetCompanyIds = requested.filter((companyId) => allowedCompanyIds.includes(companyId));
    if (targetCompanyIds.length === 0) return null;
  }
  return { allowedCompanyIds, targetCompanyIds };
}

/** Names of the caller's authorized companies, for the journal's company picker. */
function journalCompanyNames(allowedCompanyIds: number[]) {
  return db
    .select({ id: companies.id, name: companies.name })
    .from(companies)
    .where(inArray(companies.id, allowedCompanyIds))
    .orderBy(companies.name);
}

export function registerCentralGlobalTransactionRoutes(app: Express, requireAuth: RequestHandler) {
  app.get("/api/global/transactions", requireAuth, requireNonPOS, async (req, res) => {
    try {
      const userId = getSessionUserId(req);
      const role = getSessionRole(req);
      const {
        startDate,
        endDate,
        companyIds: companyIdsParam,
        voucherType,
        currency,
        search,
        optional: optionalParam,
        includeFactory: includeFactoryParam,
        page: pageParam,
        limit: limitParam,
      } = req.query as Record<string, string>;

      const page = Math.max(1, Number.parseInt(pageParam || "1", 10) || 1);
      const limit = Math.min(200, Math.max(1, Number.parseInt(limitParam || "50", 10) || 50));
      const includeFactory = includeFactoryParam === "true";
      const headerRequest = parseJournalHeaderRequest(req.query);
      if (!headerRequest) return res.status(400).json({ code: "INVALID_COLUMN_FILTERS" });

      const scope = await resolveJournalCompanies(userId, role, includeFactory, companyIdsParam);
      if (!scope) return res.json(emptyResult(page, Boolean(headerRequest.facet)));
      const { allowedCompanyIds, targetCompanyIds } = scope;

      // All Daybook is a unified DISPLAY feed: posted vouchers + non-voucher
      // offload events. Accounting entries are never created or adjusted here.
      const journal = await getGlobalDaybookFeed({
        targetCompanyIds,
        startDate,
        endDate,
        voucherType,
        currency,
        optional: optionalParam,
        search,
        page,
        limit,
        ...headerRequest,
      });
      if (headerRequest.facet) return res.json(journal);
      return res.json({ ...journal, companies: await journalCompanyNames(allowedCompanyIds) });
    } catch (error) {
      logger.error("[CentralGlobalTransactions]", { error });
      return sendHttpError(res, error, { message: "Failed to fetch global transactions" });
    }
  });

  app.get("/api/global/transactions/voucher-types", requireAuth, requireNonPOS, async (req, res) => {
    try {
      const userId = getSessionUserId(req);
      const role = getSessionRole(req);
      const allowedCompanyIds = await resolveAllowedGlobalCompanyIds(userId, role);
      if (allowedCompanyIds.length === 0) return res.json([]);

      const privileged = isRoleIn(MANAGEMENT_ROLES, role);
      const types = await db
        .selectDistinct({ voucherType: vouchers.voucherType })
        .from(vouchers)
        .where(and(inArray(vouchers.companyId, allowedCompanyIds), ...(privileged ? [] : [isNull(vouchers.deletedAt)])))
        .orderBy(vouchers.voucherType);

      return res.json(types.map((row) => row.voucherType));
    } catch (error) {
      logger.error("[CentralGlobalTransactions/types]", { error });
      return sendHttpError(res, error, { message: "Failed to fetch voucher types" });
    }
  });
}

// Extracted from ./factoryDaybookPaginationRoutes.ts
import type { Request, Response } from "express";
import { and, eq, inArray, or } from "drizzle-orm";
import { db } from "../../../db";
import { factoryBaleProducts, factoryBales, factoryUserProfiles } from "@shared/schema";
import { parseMoneyInput, toMoney } from "../../../lib/money";
import { parsePositiveInt } from "../../../lib/listPagination";
import { getClientDate } from "../../../lib/dateUtils";
import { defined } from "@shared/defined";

const MAX_PAGE_SIZE = 250;
const DEFAULT_PAGE_SIZE = 100;

export function wantsPagination(req: Request): boolean {
  return (
    req.query.pagination === "1" ||
    req.query.page !== undefined ||
    req.query.limit !== undefined ||
    req.query.pageSize !== undefined ||
    req.query.offset !== undefined
  );
}

function parsePagination(req: Request): { page: number; limit: number; offset: number } {
  const limit = Math.min(MAX_PAGE_SIZE, parsePositiveInt(req.query.limit ?? req.query.pageSize, DEFAULT_PAGE_SIZE));
  if (req.query.offset !== undefined) {
    const offset = Math.max(0, Number.parseInt(String(req.query.offset), 10) || 0);
    return { page: Math.floor(offset / limit) + 1, limit, offset };
  }
  const page = parsePositiveInt(req.query.page, 1);
  return { page, limit, offset: (page - 1) * limit };
}

function normalizeDateFilter(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
}

type BaleStockDaybookRow = {
  id: number;
  txType: string | null;
  metaJson: string | null;
  amountCurrency: string | null;
  amountUsd: string | null;
};

async function deriveBaleStockEntryAmounts(rows: BaleStockDaybookRow[], companyId: number): Promise<void> {
  // Live synthetic production rows already contain exact per-bale prices.
  const baleRows = rows.filter((row) => row.id > 0 && row.txType === "BALE_STOCK_ENTRY" && row.metaJson);
  if (baleRows.length === 0) return;

  const baleIdToRows = indexBaleRows(baleRows);
  if (baleIdToRows.size === 0) return;

  const baleRecords = await db
    .select({
      id: factoryBales.id,
      productId: factoryBales.productId,
      articleCode: factoryBales.articleCode,
    })
    .from(factoryBales)
    .where(inArray(factoryBales.id, [...baleIdToRows.keys()]));

  const productIds = [...new Set(baleRecords.map((row) => row.productId).filter((id): id is number => id != null))];
  const articleCodes = [
    ...new Set(baleRecords.map((row) => row.articleCode).filter((code): code is string => Boolean(code))),
  ];

  const productMatches = [];
  if (productIds.length > 0) productMatches.push(inArray(factoryBaleProducts.id, productIds));
  if (articleCodes.length > 0) productMatches.push(inArray(factoryBaleProducts.articleCode, articleCodes));

  const products =
    productMatches.length === 0
      ? []
      : await db
          .select({
            id: factoryBaleProducts.id,
            articleCode: factoryBaleProducts.articleCode,
            productionPrice: factoryBaleProducts.productionPrice,
          })
          .from(factoryBaleProducts)
          .where(
            and(
              eq(factoryBaleProducts.companyId, companyId),
              productMatches.length === 1 ? productMatches[0] : defined(or(...productMatches), "product match filter")
            )
          );

  const priceByProductId = new Map<number, number>();
  const priceByArticleCode = new Map<string, number>();
  for (const product of products) {
    const price = toMoney(product.productionPrice).toNumber();
    priceByProductId.set(product.id, price);
    if (product.articleCode) priceByArticleCode.set(product.articleCode, price);
  }

  const calculateRowTotals = () => {
    const rowTotals = new Map<number, number>();
    for (const bale of baleRecords) {
      let price = bale.productId ? priceByProductId.get(bale.productId) || 0 : 0;
      if (price === 0 && bale.articleCode) price = priceByArticleCode.get(bale.articleCode) || 0;
      for (const row of baleIdToRows.get(bale.id) ?? []) {
        rowTotals.set(row.id, (rowTotals.get(row.id) || 0) + price);
      }
    }
    return rowTotals;
  };
  const rowTotals = calculateRowTotals();

  for (const row of baleRows) {
    const derived = rowTotals.get(row.id);
    if (derived && derived > 0) {
      row.amountCurrency = derived.toFixed(2);
      row.amountUsd = derived.toFixed(2);
    }
  }
}

/** Company, visibility scope, filters and paging of one paginated Daybook request. */
export async function factoryDaybookRequestStep1(req: Request, res: Response) {
  const session = req.session;
  const companyId = session.factoryCompanyId || session.currentCompanyId;
  if (!companyId) return { done: true as const, value: res.status(400).json({ message: "No company selected" }) };

  const currentUserId = session.userId != null ? String(session.userId) : undefined;
  const role = String(session.currentRole || session.role || "");
  const elevatedRole = ["Admin", "Owner", "Developer", "View Only", "Create Only"].includes(role);

  let ownOnly = false;
  if (currentUserId) {
    const [profile] = await db
      .select({ hiddenCostFields: factoryUserProfiles.hiddenCostFields })
      .from(factoryUserProfiles)
      .where(and(eq(factoryUserProfiles.companyId, companyId), eq(factoryUserProfiles.userId, currentUserId)));
    ownOnly = Boolean(profile?.hiddenCostFields?.includes("daybook_own_only"));
  }

  let startDate = normalizeDateFilter(req.query.startDate);
  let endDate = normalizeDateFilter(req.query.endDate);
  if (req.query.startDate === undefined && req.query.endDate === undefined) {
    const today = getClientDate(req);
    startDate = today;
    endDate = today;
  }

  const txType = typeof req.query.txType === "string" && req.query.txType !== "ALL" ? req.query.txType : undefined;
  const currencyCode =
    typeof req.query.currencyCode === "string" && req.query.currencyCode !== "ALL" ? req.query.currencyCode : undefined;
  const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
  const optionalStatus = String(req.query.optionalStatus ?? req.query.statusFilter ?? "all");
  const minAmount = parseMoneyInput(String(req.query.minAmount ?? ""))?.toNumber() ?? NaN;
  const maxAmount = parseMoneyInput(String(req.query.maxAmount ?? ""))?.toNumber() ?? NaN;
  const { page, limit, offset } = parsePagination(req);
  return {
    done: false as const,
    companyId,
    currentUserId,
    elevatedRole,
    ownOnly,
    startDate,
    endDate,
    txType,
    currencyCode,
    search,
    optionalStatus,
    minAmount,
    maxAmount,
    page,
    limit,
    offset,
  };
}

/** Sends one Daybook page: derived bale amounts, the pagination headers and the body. */
export async function sendFactoryDaybookPage(
  res: Response,
  rows: Array<{ total?: unknown; items?: unknown }>,
  { companyId, page, limit }: { companyId: number; page: number; limit: number }
) {
  const total = Number(rows[0]?.total || 0);
  const items = Array.isArray(rows[0]?.items) ? rows[0].items : [];
  await deriveBaleStockEntryAmounts(items as BaleStockDaybookRow[], companyId);

  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
  res.setHeader("X-Total-Count", String(total));
  res.setHeader("X-Page", String(page));
  res.setHeader("X-Page-Size", String(limit));
  res.setHeader("X-Total-Pages", String(totalPages));
  res.setHeader("Access-Control-Expose-Headers", "X-Total-Count, X-Page, X-Page-Size, X-Total-Pages");

  return res.json({
    items,
    total,
    page,
    limit,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1 && totalPages > 0,
  });
}

function indexBaleRows(baleRows: BaleStockDaybookRow[]) {
  const baleIdToRows = new Map();
  for (const row of baleRows) {
    try {
      const meta = JSON.parse(row.metaJson || "{}");
      const bales = Array.isArray(meta.bales) ? meta.bales : [];
      for (const bale of bales) {
        const id = Number.parseInt(String(bale.id), 10);
        if (!Number.isInteger(id) || String(id) !== String(bale.id)) continue;
        const linked = baleIdToRows.get(id) ?? [];
        linked.push(row);
        baleIdToRows.set(id, linked);
      }
    } catch {
      // Preserve the stored amount when legacy metadata cannot be parsed.
    }
  }
  return baleIdToRows;
}

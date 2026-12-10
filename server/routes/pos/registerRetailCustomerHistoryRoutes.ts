// Extracted from ./retailCustomerRoutes.ts
import { requireRetailLocationScope } from "./retailLocationAccess";
import type { Express } from "express";
import { and, asc, count, desc, eq, exists, gte, inArray, isNull, lte, or, sql, type SQL } from "drizzle-orm";
import {
  normalizeRetailReceiptNumber,
  parseRetailSaleSearchDate,
  retailSaleSearchSchema,
} from "./retailSaleSearchParsing";
import {
  customers,
  locations,
  retailBrands,
  retailPosReturnItems,
  retailPosReturns,
  retailPosSaleItems,
  retailPosSales,
  retailProductVariants,
  retailProducts,
  retailStockOperations,
} from "@shared/schema";
import { requireAuth } from "../../auth";
import { db } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { punctuationInsensitiveSearch } from "../../lib/searchNormalization";
import { loadSaleResponse } from "../../services/retail/retail-sale/retailSaleService";
import { ensureCompanyLocation, requireRetailCompany } from "./retailPosContext";
import {
  retailSalesHistoryHeaderContract,
  retailSalesHistoryHeaderFields,
  retailSalesHistoryHeaderKinds,
  type RetailSalesHistoryHeaderField,
  type RetailSalesHistoryHeaders,
} from "@shared/retailSalesHistoryHeaderFilters";
import { parseHeaderOperand } from "@shared/columnHeaderConditions";

function historyHeaderExpression(field: RetailSalesHistoryHeaderField, timeZone: string): SQL {
  if (field === "receipt") return sql`${retailPosSales.id}`;
  if (field === "date") return sql`TO_CHAR(${retailPosSales.createdAt} AT TIME ZONE ${timeZone}, 'YYYY-MM-DD')`;
  if (field === "customer") return sql`COALESCE(NULLIF(BTRIM(${customers.legalName}), ''), 'Walk-in')`;
  return sql`${retailPosSales.status}`;
}

function historyHeaderPredicate(
  headers: RetailSalesHistoryHeaders,
  timeZone: string,
  skip?: RetailSalesHistoryHeaderField
): SQL | undefined {
  const predicates: SQL[] = [];
  for (const field of retailSalesHistoryHeaderFields) {
    if (field === skip) continue;
    const expression = historyHeaderExpression(field, timeZone);
    const selection = headers.filters[field];
    if (selection) {
      const strings = selection.values.filter((value): value is string => value !== null);
      const values = field === "receipt" ? strings.map(Number).filter(Number.isFinite) : strings;
      const exact = values.length ? inArray(expression, values) : sql`FALSE`;
      const selected = selection.values.includes(null) ? sql`(${exact} OR ${expression} IS NULL)` : exact;
      predicates.push(selection.mode === "exclude" ? sql`NOT COALESCE(${selected}, FALSE)` : selected);
    }
    const condition = headers.conditions?.[field];
    if (!condition) continue;
    const kind = retailSalesHistoryHeaderKinds[field];
    const low = parseHeaderOperand(kind, condition.value);
    if (kind === "text") {
      const normalized = String(low).toLowerCase();
      predicates.push(
        condition.operator === "equals"
          ? sql`LOWER(${expression}) = ${normalized}`
          : sql`POSITION(${normalized} IN LOWER(${expression})) > 0`
      );
    } else if (condition.operator === "equals") predicates.push(sql`${expression} = ${low}`);
    else if (condition.operator === "gte") predicates.push(sql`${expression} >= ${low}`);
    else if (condition.operator === "lte") predicates.push(sql`${expression} <= ${low}`);
    else if (condition.operator === "gt") predicates.push(sql`${expression} > ${low}`);
    else if (condition.operator === "lt") predicates.push(sql`${expression} < ${low}`);
    else if (condition.operator === "between")
      predicates.push(sql`${expression} BETWEEN ${low} AND ${parseHeaderOperand(kind, condition.end!)}`);
  }
  return predicates.length ? and(...predicates) : undefined;
}

export function registerRetailCustomerHistoryRoutes(app: Express) {
  /** Purchase, receipt, return and exchange history for one customer. */
  app.get("/api/pos/retail/customers/:id/history", requireAuth, async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      const scope = await requireRetailLocationScope(req, res, companyId);
      if (!scope) return;
      const customerId = Number(req.params.id);
      if (!Number.isInteger(customerId) || customerId <= 0) {
        return res.status(400).json({ message: "Invalid customer" });
      }
      const limit = Math.min(Math.max(Number(req.query.limit) || 25, 1), 100);
      const [customer] = await db
        .select({
          id: customers.id,
          code: customers.code,
          legalName: customers.legalName,
          phone: customers.phone,
          active: customers.active,
          createdAt: customers.createdAt,
        })
        .from(customers)
        .where(and(eq(customers.id, customerId), eq(customers.companyId, companyId), isNull(customers.deletedAt)))
        .limit(1);
      if (!customer) return res.status(404).json({ message: "Customer not found" });

      const saleRows = await db
        .select({ id: retailPosSales.id })
        .from(retailPosSales)
        .where(
          and(
            eq(retailPosSales.companyId, companyId),
            eq(retailPosSales.customerId, customerId),
            scope.locations ? inArray(retailPosSales.locationId, scope.locations) : undefined
          )
        )
        .orderBy(desc(retailPosSales.createdAt))
        .limit(limit);
      const saleIds = saleRows.map((row) => row.id);
      const sales = (await Promise.all(saleIds.map((saleId) => loadSaleResponse(companyId, saleId)))).filter(Boolean);

      const returnsById = await loadCustomerReturns(saleIds, companyId);

      const exchangeRows = saleIds.length
        ? await db
            .select({
              id: retailStockOperations.id,
              referenceId: retailStockOperations.referenceId,
              metadata: retailStockOperations.metadata,
              createdAt: retailStockOperations.createdAt,
            })
            .from(retailStockOperations)
            .where(
              and(
                eq(retailStockOperations.companyId, companyId),
                eq(retailStockOperations.operationType, "exchange"),
                inArray(
                  retailStockOperations.referenceId,
                  saleIds.map((id) => String(id))
                )
              )
            )
            .orderBy(desc(retailStockOperations.createdAt))
        : [];

      const totalSpent = sales.reduce((sum, sale) => sum + Number(sale?.totalAmount ?? 0), 0);
      const totalRefunded = [...returnsById.values()].reduce((sum, entry) => sum + Number(entry.refundAmount ?? 0), 0);
      res.json({
        customer,
        sales,
        returns: [...returnsById.values()],
        exchanges: exchangeRows.map((row) => ({
          id: row.id,
          originalSaleId: Number(row.referenceId ?? 0),
          newSaleId: Number((row.metadata as Record<string, unknown>)?.newSaleId ?? 0),
          returnId: Number((row.metadata as Record<string, unknown>)?.returnId ?? 0),
          refundValue: Number((row.metadata as Record<string, unknown>)?.refundValue ?? 0),
          createdAt: row.createdAt,
        })),
        summary: {
          saleCount: sales.length,
          totalSpent,
          totalRefunded,
          lastPurchaseAt: sales[0]?.createdAt ?? null,
        },
      });
    } catch (error) {
      res.status(400).json({ message: getErrorMessage(error) });
    }
  });

  /** Historic sale search: receipt number, customer, item/barcode, date, location. */
  app.get("/api/pos/retail/sales/search", requireAuth, async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      const query = retailSaleSearchSchema.parse({
        receipt: req.query.receipt,
        customerId: req.query.customerId,
        barcode: req.query.barcode,
        search: req.query.search,
        dateFrom: req.query.dateFrom,
        dateTo: req.query.dateTo,
        locationId: req.query.locationId,
        limit: req.query.limit,
      });
      const limit = query.limit ?? 25;
      const scope = await requireRetailLocationScope(req, res, companyId, query.locationId);
      if (!scope) return;
      if (query.locationId) await ensureCompanyLocation(companyId, query.locationId);

      const conditions = [eq(retailPosSales.companyId, companyId)];
      if (scope.locations) conditions.push(inArray(retailPosSales.locationId, scope.locations));
      if (query.customerId) conditions.push(eq(retailPosSales.customerId, query.customerId));
      if (query.locationId) conditions.push(eq(retailPosSales.locationId, query.locationId));
      const from = parseRetailSaleSearchDate(query.dateFrom, false);
      const to = parseRetailSaleSearchDate(query.dateTo, true);
      if (from) conditions.push(gte(retailPosSales.createdAt, from));
      if (to) conditions.push(lte(retailPosSales.createdAt, to));

      if (query.receipt) {
        const receiptId = normalizeRetailReceiptNumber(query.receipt);
        if (receiptId) conditions.push(eq(retailPosSales.id, receiptId));
        else return res.json([]);
      }

      if (query.barcode || query.search) {
        const saleIds = await searchSalesByItem(companyId, query);
        if (!saleIds.length) return res.json([]);
        conditions.push(inArray(retailPosSales.id, saleIds));
      }

      const rows = await db
        .select({ id: retailPosSales.id })
        .from(retailPosSales)
        .leftJoin(locations, eq(locations.id, retailPosSales.locationId))
        .where(and(...conditions))
        .orderBy(desc(retailPosSales.createdAt))
        .limit(limit);
      const results = (await Promise.all(rows.map((row) => loadSaleResponse(companyId, row.id)))).filter(Boolean);
      res.json(results);
    } catch (error) {
      res.status(400).json({ message: getErrorMessage(error) });
    }
  });

  /** Paged history contract. Keeps the legacy array endpoint intact. */
  app.get("/api/pos/retail/sales/search-page", requireAuth, async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      const query = retailSaleSearchSchema.parse({
        receipt: req.query.receipt,
        customerId: req.query.customerId,
        barcode: req.query.barcode,
        search: req.query.search,
        dateFrom: req.query.dateFrom,
        dateTo: req.query.dateTo,
        locationId: req.query.locationId,
      });
      const page = Math.max(Number(req.query.page) || 1, 1);
      const pageSize = Math.min(Math.max(Number(req.query.pageSize) || 25, 1), 100);
      if (!Number.isInteger(page) || !Number.isInteger(pageSize))
        return res.status(400).json({ message: "Invalid page" });
      if (query.locationId) await ensureCompanyLocation(companyId, query.locationId);
      const headers = retailSalesHistoryHeaderContract.parse(req.query.headerFilters);
      if (!headers) return res.status(400).json({ message: "Invalid column filters" });
      const timeZone = typeof req.query.timeZone === "string" ? req.query.timeZone : "UTC";
      if (timeZone.length > 64 || !/^[A-Za-z0-9_+\-/]+$/.test(timeZone))
        return res.status(400).json({ message: "Invalid time zone" });

      const conditions = [eq(retailPosSales.companyId, companyId)];
      if (query.customerId) conditions.push(eq(retailPosSales.customerId, query.customerId));
      if (query.locationId) conditions.push(eq(retailPosSales.locationId, query.locationId));
      const from = parseRetailSaleSearchDate(query.dateFrom, false);
      const to = parseRetailSaleSearchDate(query.dateTo, true);
      if (from) conditions.push(gte(retailPosSales.createdAt, from));
      if (to) conditions.push(lte(retailPosSales.createdAt, to));
      if (query.receipt) {
        const receiptId = normalizeRetailReceiptNumber(query.receipt);
        if (!receiptId) return res.json({ items: [], total: 0, page: 1, pageSize, totalPages: 0 });
        conditions.push(eq(retailPosSales.id, receiptId));
      }
      if (query.barcode || query.search) {
        const itemConditions = [
          eq(retailPosSaleItems.companyId, companyId),
          eq(retailPosSaleItems.saleId, retailPosSales.id),
        ];
        if (query.barcode) itemConditions.push(eq(retailProductVariants.barcode, query.barcode));
        if (query.search)
          itemConditions.push(
            or(
              punctuationInsensitiveSearch(retailProducts.name, query.search),
              punctuationInsensitiveSearch(retailProducts.code, query.search),
              punctuationInsensitiveSearch(retailProductVariants.sku, query.search),
              punctuationInsensitiveSearch(retailProductVariants.barcode, query.search),
              punctuationInsensitiveSearch(retailProductVariants.color, query.search),
              punctuationInsensitiveSearch(retailProductVariants.size, query.search),
              punctuationInsensitiveSearch(retailBrands.name, query.search)
            )!
          );
        conditions.push(
          exists(
            db
              .select({ id: retailPosSaleItems.id })
              .from(retailPosSaleItems)
              .innerJoin(retailProductVariants, eq(retailProductVariants.id, retailPosSaleItems.variantId))
              .innerJoin(retailProducts, eq(retailProducts.id, retailProductVariants.productId))
              .leftJoin(retailBrands, eq(retailBrands.id, retailProducts.brandId))
              .where(and(...itemConditions))
          )
        );
      }
      const customerJoin = and(eq(customers.id, retailPosSales.customerId), eq(customers.companyId, companyId));
      if (req.query.headerField !== undefined) {
        if (
          !retailSalesHistoryHeaderContract.isField(req.query.headerField) ||
          typeof req.query.headerSearch !== "string" ||
          req.query.headerSearch.length > 500 ||
          !/^\d+$/.test(String(req.query.headerOffset ?? "0"))
        )
          return res.status(400).json({ message: "Invalid column facet request" });
        const field = req.query.headerField;
        const expression = historyHeaderExpression(field, timeZone);
        const search = req.query.headerSearch.trim().toLowerCase();
        const facetWhere = and(
          ...conditions,
          historyHeaderPredicate(headers, timeZone, field),
          search ? sql`POSITION(${search} IN LOWER(COALESCE((${expression})::text, '(Blanks)'))) > 0` : undefined
        );
        const offset = Math.min(Number(req.query.headerOffset ?? 0), 10000);
        const rows = await db
          .select({ value: expression })
          .from(retailPosSales)
          .leftJoin(customers, customerJoin)
          .where(facetWhere)
          .groupBy(expression)
          .orderBy(asc(expression))
          .limit(76)
          .offset(offset);
        return res.json({
          values: rows.slice(0, 75).map((row) => (row.value === null ? null : String(row.value))),
          nextOffset: rows.length > 75 ? offset + 75 : null,
        });
      }
      const where = and(...conditions, historyHeaderPredicate(headers, timeZone));
      const [totalRow] = await db
        .select({ value: count() })
        .from(retailPosSales)
        .leftJoin(customers, customerJoin)
        .where(where);
      const total = Number(totalRow?.value ?? 0);
      const totalPages = total ? Math.ceil(total / pageSize) : 0;
      const safePage = totalPages ? Math.min(page, totalPages) : 1;
      const rawOrderExpression = headers.sort ? historyHeaderExpression(headers.sort.field, timeZone) : undefined;
      const orderExpression =
        headers.sort && rawOrderExpression && retailSalesHistoryHeaderKinds[headers.sort.field] === "text"
          ? sql`LOWER(${rawOrderExpression})`
          : rawOrderExpression;
      const orderDirection = headers.sort?.direction === "asc" ? asc : desc;
      const rows = await db
        .select({ id: retailPosSales.id })
        .from(retailPosSales)
        .leftJoin(customers, customerJoin)
        .where(where)
        .orderBy(
          ...(orderExpression
            ? [orderDirection(orderExpression), desc(retailPosSales.id)]
            : [desc(retailPosSales.createdAt), desc(retailPosSales.id)])
        )
        .limit(pageSize)
        .offset((safePage - 1) * pageSize);
      const items = (await Promise.all(rows.map((row) => loadSaleResponse(companyId, row.id)))).filter(Boolean);
      res.json({ items, total, page: safePage, pageSize, totalPages });
    } catch (error) {
      res.status(400).json({ message: getErrorMessage(error) });
    }
  });
}

async function loadCustomerReturns(saleIds: number[], companyId: number) {
  const returnRows = saleIds.length
    ? await db
        .select({
          id: retailPosReturns.id,
          saleId: retailPosReturns.saleId,
          refundAmount: retailPosReturns.refundAmount,
          refundTaxAmount: retailPosReturns.refundTaxAmount,
          notes: retailPosReturns.notes,
          createdAt: retailPosReturns.createdAt,
          itemId: retailPosReturnItems.id,
          variantId: retailPosReturnItems.variantId,
          quantity: retailPosReturnItems.quantity,
          grossUnitPrice: retailPosReturnItems.grossUnitPrice,
          productName: retailProducts.name,
          color: retailProductVariants.color,
          size: retailProductVariants.size,
        })
        .from(retailPosReturns)
        .leftJoin(retailPosReturnItems, eq(retailPosReturnItems.returnId, retailPosReturns.id))
        .leftJoin(retailProductVariants, eq(retailProductVariants.id, retailPosReturnItems.variantId))
        .leftJoin(retailProducts, eq(retailProducts.id, retailProductVariants.productId))
        .where(and(eq(retailPosReturns.companyId, companyId), inArray(retailPosReturns.saleId, saleIds)))
        .orderBy(desc(retailPosReturns.createdAt))
    : [];
  const returnsById = new Map<number, Record<string, unknown>>();
  for (const row of returnRows) {
    const entry = returnsById.get(row.id) ?? {
      id: row.id,
      saleId: row.saleId,
      refundAmount: Number(row.refundAmount ?? 0),
      refundTaxAmount: Number(row.refundTaxAmount ?? 0),
      notes: row.notes ?? null,
      createdAt: row.createdAt,
      items: [] as Array<Record<string, unknown>>,
    };
    if (row.itemId) {
      (entry.items as Array<Record<string, unknown>>).push({
        id: row.itemId,
        variantId: row.variantId,
        productName: row.productName,
        color: row.color,
        size: row.size,
        quantity: Number(row.quantity ?? 0),
        grossUnitPrice: Number(row.grossUnitPrice ?? 0),
      });
    }
    returnsById.set(row.id, entry);
  }
  return returnsById;
}

async function searchSalesByItem(companyId: number, query: { barcode?: string; search?: string }) {
  const itemConditions = [eq(retailPosSaleItems.companyId, companyId)];
  if (query.barcode) itemConditions.push(eq(retailProductVariants.barcode, query.barcode));
  if (query.search) {
    itemConditions.push(
      or(
        punctuationInsensitiveSearch(retailProducts.name, query.search),
        punctuationInsensitiveSearch(retailProducts.code, query.search),
        punctuationInsensitiveSearch(retailProductVariants.sku, query.search),
        punctuationInsensitiveSearch(retailProductVariants.barcode, query.search),
        punctuationInsensitiveSearch(retailProductVariants.color, query.search),
        punctuationInsensitiveSearch(retailProductVariants.size, query.search),
        punctuationInsensitiveSearch(retailBrands.name, query.search)
      )!
    );
  }
  const matchingSales = await db
    .selectDistinct({ saleId: retailPosSaleItems.saleId })
    .from(retailPosSaleItems)
    .innerJoin(retailProductVariants, eq(retailProductVariants.id, retailPosSaleItems.variantId))
    .innerJoin(retailProducts, eq(retailProducts.id, retailProductVariants.productId))
    .leftJoin(retailBrands, eq(retailBrands.id, retailProducts.brandId))
    .where(and(...itemConditions))
    .limit(500);
  const saleIds = matchingSales.map((row) => row.saleId);
  return saleIds;
}

// Extracted from ./retailStockCountRoutes.ts
import type { Express, Request, Response } from "express";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { retailProductVariants, retailProducts, retailStockCountSessions } from "@shared/schema";
import { requireAuth } from "../../auth";
import { db } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { emptyQuery, idParams, validateRequest, validatedInput, type RequestSchemas } from "../../lib/validateRequest";
import { toCsv } from "../../services/retail/retailVariantReports";
import {
  createRetailStockCountSession,
  listRetailStockCountSessions,
  pageRetailStockCountSessions,
  loadRetailStockCountSession,
  loadRetailStockCountVarianceReport,
  recordRetailStockCountEntry,
  RetailStockCountConflictError,
  RetailStockCountValidationError,
  startRetailStockCountSession,
} from "../../services/retail/retail-stock-count/retailStockCount";
import { retailStockCountHistoryContract } from "@shared/retailStockCountHistoryHeaders";
import { requireRetailLocationScope } from "./retailLocationAccess";
import { currentUserId, ensureCompanyLocation, requireRetailCompany } from "./retailPosContext";

const createSchema = z.strictObject({
  locationId: z.coerce.number().int().positive(),
  notes: z.string().trim().max(2000).nullable().optional(),
  includeAllVariants: z.boolean().optional(),
  startNow: z.boolean().optional(),
});

const scanSchema = z
  .strictObject({
    barcode: z.string().trim().min(1).max(191).optional(),
    variantId: z.coerce.number().int().positive().optional(),
    quantity: z.coerce.number().finite().positive().optional(),
    mode: z.enum(["increment", "set"]).optional(),
    note: z.string().trim().max(1000).nullable().optional(),
  })
  .refine((value) => Boolean(value.barcode) || Boolean(value.variantId), {
    message: "A barcode or variant is required",
  });

// Transitions with no required field may be posted with no body at all.
export const sessionInput = <T extends z.ZodType>(body: T) =>
  ({ params: idParams, query: emptyQuery, body: body.optional() }) satisfies RequestSchemas;

const createInput = { query: emptyQuery, body: createSchema } satisfies RequestSchemas;
const startInput = sessionInput(z.strictObject({ includeAllVariants: z.boolean().optional() }));
const scanInput = { params: idParams, query: emptyQuery, body: scanSchema } satisfies RequestSchemas;

const SESSION_COUNT_COLUMNS = [
  { key: "code", label: "Session" },
  { key: "status", label: "Status" },
  { key: "locationName", label: "Location" },
  { key: "snapshotAt", label: "Snapshot at" },
  { key: "finalizedAt", label: "Finalized at" },
  { key: "lineCount", label: "Lines" },
  { key: "countedLineCount", label: "Counted" },
  { key: "uncountedLineCount", label: "Uncounted" },
  { key: "varianceLineCount", label: "Variance lines" },
  { key: "unexpectedLineCount", label: "Unexpected" },
  { key: "expectedQuantityTotal", label: "Expected qty" },
  { key: "countedQuantityTotal", label: "Counted qty" },
  { key: "varianceQuantityTotal", label: "Variance qty" },
  { key: "varianceValueTotal", label: "Variance value" },
];

function sendCsv(res: Parameters<Parameters<Express["get"]>[1]>[1], name: string, csv: string) {
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${name}-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send(csv);
}

export function respondStockCountError(res: Parameters<Parameters<Express["post"]>[1]>[1], error: unknown): void {
  if (error instanceof RetailStockCountConflictError) {
    res.status(409).json({ message: error.message, code: error.code, details: error.details });
    return;
  }
  if (error instanceof RetailStockCountValidationError) {
    res.status(400).json({ message: error.message });
    return;
  }
  const message = getErrorMessage(error);
  res.status(message.includes("not found") ? 404 : 400).json({ message });
}

// A session's location is fixed at creation. Check its stored identity before any
// detail, scan, review, cancellation, or finalization uses a caller-supplied session ID.
export async function requireStockCountSessionCompany(req: Request, res: Response) {
  const companyId = await requireRetailCompany(req, res);
  if (!companyId) return null;
  const scope = await requireRetailLocationScope(req, res, companyId);
  if (!scope) return null;
  const sessionId = Number(req.params.id);
  if (!Number.isSafeInteger(sessionId) || sessionId <= 0 || sessionId > 2147483647) {
    res.status(400).json({ message: "Invalid session" });
    return null;
  }
  if (scope.locations) {
    const [session] = await db
      .select({ id: retailStockCountSessions.id })
      .from(retailStockCountSessions)
      .where(
        and(
          eq(retailStockCountSessions.companyId, companyId),
          eq(retailStockCountSessions.id, sessionId),
          inArray(retailStockCountSessions.locationId, scope.locations)
        )
      )
      .limit(1);
    if (!session) {
      res.status(404).json({ message: "Stock count session not found" });
      return null;
    }
  }
  return companyId;
}

export function registerRetailStockCountSessionRoutes(app: Express) {
  app.get("/api/pos/retail/stock-counts", requireAuth, async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      const location = Number(req.query.locationId);
      const locationId = Number.isInteger(location) && location > 0 ? location : undefined;
      const scope = await requireRetailLocationScope(req, res, companyId, locationId);
      if (!scope) return;
      const sessions = await loadCountReportSessions(
        companyId,
        locationId,
        scope.locations,
        req,
        Number(req.query.limit) || undefined
      );
      res.json(sessions);
    } catch (error) {
      res.status(400).json({ message: getErrorMessage(error) });
    }
  });

  app.get("/api/pos/retail/stock-counts/page", requireAuth, async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      const location = Number(req.query.locationId);
      const locationId = Number.isInteger(location) && location > 0 ? location : undefined;
      const scope = await requireRetailLocationScope(req, res, companyId, locationId);
      if (!scope) return;
      if (locationId !== undefined) await ensureCompanyLocation(companyId, locationId);
      const headers = retailStockCountHistoryContract.parse(req.query.headerFilters);
      if (!headers) return res.status(400).json({ message: "Invalid column filters" });
      const page = Math.max(Number(req.query.page) || 1, 1);
      const pageSize = Math.min(Math.max(Number(req.query.pageSize) || 25, 1), 100);
      if (!Number.isInteger(page) || !Number.isInteger(pageSize))
        return res.status(400).json({ message: "Invalid page" });
      const timeZone = typeof req.query.timeZone === "string" ? req.query.timeZone : "UTC";
      if (timeZone.length > 64 || !/^[A-Za-z0-9_+\-/]+$/.test(timeZone))
        return res.status(400).json({ message: "Invalid time zone" });
      const facetField = req.query.headerField;
      if (
        facetField !== undefined &&
        (!retailStockCountHistoryContract.isField(facetField) ||
          typeof req.query.headerSearch !== "string" ||
          !/^\d+$/.test(String(req.query.headerOffset ?? "0")))
      )
        return res.status(400).json({ message: "Invalid column facet request" });
      const result = await pageRetailStockCountSessions({
        companyId,
        filters: {
          locationId,
          allowedLocationIds: scope.locations,
          status: typeof req.query.status === "string" && req.query.status ? req.query.status : undefined,
          from: typeof req.query.from === "string" && req.query.from ? new Date(req.query.from) : undefined,
          to: typeof req.query.to === "string" && req.query.to ? new Date(req.query.to) : undefined,
        },
        headers,
        timeZone,
        page,
        pageSize,
        facetField: retailStockCountHistoryContract.isField(facetField) ? facetField : undefined,
        facetSearch: typeof req.query.headerSearch === "string" ? req.query.headerSearch : undefined,
        facetOffset: Number(req.query.headerOffset ?? 0),
      });
      res.json(result);
    } catch (error) {
      res.status(400).json({ message: getErrorMessage(error) });
    }
  });

  /** History + variance report, optionally as CSV. Registered before `/:id`. */
  app.get("/api/pos/retail/stock-counts/report", requireAuth, async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      const location = Number(req.query.locationId);
      const locationId = Number.isInteger(location) && location > 0 ? location : undefined;
      const scope = await requireRetailLocationScope(req, res, companyId, locationId);
      if (!scope) return;
      const sessions = await loadCountReportSessions(companyId, locationId, scope.locations, req, 200);
      if (req.query.format === "csv") {
        return sendCsv(
          res,
          "retail-stock-counts",
          toCsv(sessions as unknown as Array<Record<string, unknown>>, SESSION_COUNT_COLUMNS)
        );
      }
      res.json({
        sessions,
        summary: {
          sessionCount: sessions.length,
          finalizedCount: sessions.filter((session) => session.status === "finalized").length,
          varianceQuantityTotal: sessions.reduce((sum, session) => sum + Number(session.varianceQuantityTotal ?? 0), 0),
          varianceValueTotal: sessions.reduce((sum, session) => sum + Number(session.varianceValueTotal ?? 0), 0),
        },
      });
    } catch (error) {
      res.status(400).json({ message: getErrorMessage(error) });
    }
  });

  app.post("/api/pos/retail/stock-counts", requireAuth, validateRequest(createInput), async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      const body = validatedInput(req, createInput).body;
      if (!(await requireRetailLocationScope(req, res, companyId, body.locationId))) return;
      await ensureCompanyLocation(companyId, body.locationId);
      const session = await createRetailStockCountSession({
        companyId,
        locationId: body.locationId,
        userId: currentUserId(req),
        notes: body.notes ?? null,
        includeAllVariants: body.includeAllVariants,
        startNow: body.startNow !== false,
      });
      res.status(201).json(session);
    } catch (error) {
      respondStockCountError(res, error);
    }
  });

  app.get("/api/pos/retail/stock-counts/:id", requireAuth, async (req, res) => {
    try {
      const companyId = await requireStockCountSessionCompany(req, res);
      if (!companyId) return;
      const sessionId = Number(req.params.id);
      const session = await loadRetailStockCountSession(companyId, sessionId);
      if (!session) return res.status(404).json({ message: "Stock count session not found" });
      res.json(session);
    } catch (error) {
      respondStockCountError(res, error);
    }
  });

  app.get("/api/pos/retail/stock-counts/:id/variance", requireAuth, async (req, res) => {
    try {
      const companyId = await requireStockCountSessionCompany(req, res);
      if (!companyId) return;
      const sessionId = Number(req.params.id);
      const report = await loadRetailStockCountVarianceReport(companyId, sessionId);
      if (!report) return res.status(404).json({ message: "Stock count session not found" });
      res.json(report);
    } catch (error) {
      respondStockCountError(res, error);
    }
  });

  app.post("/api/pos/retail/stock-counts/:id/start", requireAuth, validateRequest(startInput), async (req, res) => {
    try {
      const companyId = await requireStockCountSessionCompany(req, res);
      if (!companyId) return;
      const { params, body } = validatedInput(req, startInput);
      const sessionId = params.id;
      const includeAllVariants = body?.includeAllVariants;
      const result = await startRetailStockCountSession({
        companyId,
        sessionId,
        userId: currentUserId(req),
        includeAllVariants,
      });
      res.json({ ...result, session: await loadRetailStockCountSession(companyId, sessionId) });
    } catch (error) {
      respondStockCountError(res, error);
    }
  });

  app.post("/api/pos/retail/stock-counts/:id/scan", requireAuth, validateRequest(scanInput), async (req, res) => {
    try {
      const companyId = await requireStockCountSessionCompany(req, res);
      if (!companyId) return;
      const { params, body } = validatedInput(req, scanInput);
      const sessionId = params.id;
      let variantId = body.variantId ?? null;
      if (!variantId && body.barcode) {
        const [variant] = await db
          .select({ id: retailProductVariants.id })
          .from(retailProductVariants)
          .innerJoin(retailProducts, eq(retailProducts.id, retailProductVariants.productId))
          .where(
            and(
              eq(retailProductVariants.barcode, body.barcode),
              eq(retailProductVariants.companyId, companyId),
              eq(retailProducts.companyId, companyId)
            )
          )
          .limit(1);
        if (!variant) {
          return res.status(404).json({ message: `No retail variant matches barcode ${body.barcode}` });
        }
        variantId = variant.id;
      }
      if (!variantId) return res.status(400).json({ message: "A barcode or variant is required" });
      const result = await recordRetailStockCountEntry({
        companyId,
        sessionId,
        userId: currentUserId(req),
        variantId,
        quantity: body.quantity ?? 1,
        mode: body.mode ?? "increment",
        note: body.note ?? null,
      });
      res.json(result);
    } catch (error) {
      respondStockCountError(res, error);
    }
  });
}

async function loadCountReportSessions(
  companyId: number,
  locationId: number | undefined,
  allowedLocations: number[] | null,
  req: Request,
  limit: number | undefined
) {
  return await listRetailStockCountSessions(companyId, {
    locationId,
    allowedLocationIds: allowedLocations,
    status: typeof req.query.status === "string" && req.query.status ? req.query.status : undefined,
    from: typeof req.query.from === "string" && req.query.from ? new Date(req.query.from) : undefined,
    to: typeof req.query.to === "string" && req.query.to ? new Date(req.query.to) : undefined,
    limit,
  });
}

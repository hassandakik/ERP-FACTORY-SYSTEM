import { parseId } from "../../../lib/parseId";
import type { Express, NextFunction, Request, Response } from "express";
import { sql } from "drizzle-orm";
import { requireAuth } from "../../../auth";
import { db } from "../../../db";
import { getErrorMessage, sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { requireActionAccess } from "../../../lib/permissionMiddleware";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../../lib/validateRequest";
import { z } from "zod";
import { writeAuditEvent } from "../../../services/audit/auditService";
import {
  applyFactoryBilingualSnapshotBackfill,
  applyFactoryBilingualSnapshotBackfillForScope,
  buildFactoryBilingualSnapshotPlan,
  fillFactoryArabicNamesForNewProduct,
  propagateFactoryArabicCatalogChange,
  type FactoryBilingualSnapshotScope,
} from "../../../services/bilingual-snapshot/factoryBilingualSnapshotService";
import { bulkBaleEditScope } from "./bulkBaleEditScope";
import { registerFactoryBilingualDocumentRoutes } from "./factoryBilingualDocumentRoutes";
import { registerFactoryBilingualSurfaceRoutes } from "./factoryBilingualSurfaceRoutes";
import { registerFactoryFrenchCatalogReadRoutes } from "./factoryFrenchCatalogReadRoutes";
import { isPrivilegedRole } from "../../../lib/privilegedRoles";

function getFactoryCompanyId(req: Request): number | null {
  const companyId = Number(req.session?.factoryCompanyId);
  return Number.isSafeInteger(companyId) && companyId > 0 ? companyId : null;
}

function isAdmin(req: Request): boolean {
  const role = String(req.user?.role ?? req.session?.currentRole ?? "");
  return isPrivilegedRole(role);
}

function booleanValue(value: unknown): boolean {
  return value === true || value === "true" || value === 1 || value === "1";
}

// booleanValue() reads true/"true"/1/"1" as true and anything else as false.
const backfillFlag = z.union([z.boolean(), z.string(), z.number()]).nullable().optional();
const backfillInput = {
  query: emptyQuery,
  body: z
    .strictObject({
      apply: backfillFlag,
      includeFinalized: backfillFlag,
      overwrite: backfillFlag,
      confirmation: z.string().nullable().optional(),
    })
    .optional(),
} satisfies RequestSchemas;

/**
 * Metadata-only writes do not create or rename product snapshots. Running a
 * full-company snapshot backfill after these requests used to turn a one-row
 * edit (for example loading-note) into dozens of schema probes and UPDATEs.
 */
function isSnapshotNeutralWrite(req: Request): boolean {
  if (/^\/customer-orders\/\d+\/(?:loading-note|hidden|date|assign-container)$/.test(req.path)) return true;

  // A price-only PATCH changes neither product identity nor Arabic snapshots.
  // Do not run the catalog propagation UPDATEs after the price has committed:
  // a failure there would incorrectly report the successful price save as failed.
  if (req.method !== "PATCH" || !/^\/bale-products\/\d+\/?$/.test(req.path)) return false;
  const body: unknown = req.body;
  if (!body || typeof body !== "object" || Array.isArray(body)) return false;
  const keys = Object.keys(body);
  return keys.length > 0 && keys.every((key) => key === "sellingPrice" || key === "productionPrice");
}

function shouldPopulateAfterWrite(req: Request): boolean {
  if (!["POST", "PATCH", "PUT"].includes(req.method)) return false;
  if (req.path.startsWith("/bilingual-snapshots/")) return false;
  if (req.path.includes("/arabic-import/")) return false;
  if (isSnapshotNeutralWrite(req)) return false;
  return /^\/(bales|bale-products|customer-proformas|customer-orders|customer-orders-loading|invoice-loading|invoice-loading-sessions|dispatch|factory-pos|bale-recode)/.test(
    req.path
  );
}
function scopeFromRequest(req: Request, payload: unknown, requestPath: string): FactoryBilingualSnapshotScope | null {
  const resolveResponseRecord = () =>
    payload && typeof payload === "object" && !Array.isArray(payload) ? (payload as Record<string, unknown>) : null;
  const responseRecord = resolveResponseRecord();
  const responseId = parseId(responseRecord?.id);
  // The compact bale-scan response tells us exactly which two snapshot rows
  // changed. Keep this synchronous post-write work row-scoped instead of
  // replaying every order-linked snapshot target before acknowledging a scan.
  if (/^\/customer-orders\/\d+\/bales$/.test(requestPath) && responseRecord?.compactBaleScan === true) {
    const resolveBaleRecord = () =>
      responseRecord.bale && typeof responseRecord.bale === "object" && !Array.isArray(responseRecord.bale)
        ? (responseRecord.bale as Record<string, unknown>)
        : null;
    const baleRecord = resolveBaleRecord();
    const lineRecord =
      responseRecord.line && typeof responseRecord.line === "object" && !Array.isArray(responseRecord.line)
        ? (responseRecord.line as Record<string, unknown>)
        : null;
    const orderBaleId = parseId(baleRecord?.id);
    const orderLineId = parseId(lineRecord?.id);
    if (orderBaleId || orderLineId) {
      return {
        ...(orderBaleId ? { orderBaleId } : {}),
        ...(orderLineId ? { orderLineId } : {}),
      };
    }
  }

  return bulkBaleEditScope(requestPath, req.body, matchPathRule(requestPath, responseId));
}

async function populateAfterSuccessfulWrite(req: Request, payload: unknown, requestPath: string): Promise<void> {
  const companyId = getFactoryCompanyId(req);
  if (!companyId) return;

  const productMatch = requestPath.match(/^\/bale-products\/(\d+)/);
  if (productMatch) {
    const productId = parseId(productMatch[1]);
    if (productId) {
      await propagateFactoryArabicCatalogChange(companyId, productId);
      return;
    }
  }

  // A new product can only name rows that already carry its own article code.
  const newProductId = requestPath === "/bale-products" ? parseId((payload as { id?: unknown } | null)?.id) : null;
  if (newProductId) {
    await fillFactoryArabicNamesForNewProduct(companyId, newProductId);
    return;
  }

  const scope = scopeFromRequest(req, payload, requestPath);
  if (scope) {
    await applyFactoryBilingualSnapshotBackfillForScope(companyId, scope);
    return;
  }

  // Preserve legacy behavior for genuinely bulk/ambiguous writes where a single
  // affected entity cannot be identified. Explicit admin backfills also continue
  // to use the full-company path below.
  await applyFactoryBilingualSnapshotBackfill(companyId, {
    includeFinalized: false,
    overwrite: false,
  });
}

function factoryBilingualSnapshotWriteMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (!shouldPopulateAfterWrite(req)) {
    next();
    return;
  }

  // req.path is mount-relative only while this middleware is executing.
  // Express restores the full request path after next(), before res.json runs.
  // Capture the Factory-relative path now so response-time route guards stay correct.
  const requestPath = req.path;
  const originalJson = res.json.bind(res);
  res.json = ((payload: unknown) => {
    if (res.statusCode < 200 || res.statusCode >= 300) return originalJson(payload);

    const responseRecord =
      payload && typeof payload === "object" && !Array.isArray(payload) ? (payload as Record<string, unknown>) : null;
    if (/^\/customer-orders\/\d+\/bales$/.test(requestPath) && responseRecord?.compactBaleScan === true) {
      // Compact scans persist the Arabic bale and order-line snapshots inside
      // the scan transaction. Avoid the generic resolver UPDATE here: live
      // production evidence showed that one-row backfill dominating scan latency.
      return originalJson(payload);
    }

    void populateAfterSuccessfulWrite(req, payload, requestPath)
      .then(() => originalJson(payload))
      .catch((error) => {
        // The write is already committed. Answering 500 here told the user a
        // saved change had failed and invited a second submission, so report
        // the write's own result and leave the Arabic names to the next pass.
        logger.error("Failed to populate Factory bilingual snapshots after write", {
          error,
          cause: getErrorMessage((error as { cause?: unknown } | null)?.cause ?? error),
          method: req.method,
          path: requestPath,
        });
        originalJson(payload);
      });
    return res;
  }) as typeof res.json;
  next();
}

export function registerFactoryBilingualSnapshotRoutes(app: Express): void {
  registerFactoryBilingualDocumentRoutes(app);
  registerFactoryBilingualSurfaceRoutes(app);
  registerFactoryFrenchCatalogReadRoutes(app);
  app.use("/api/factory", factoryBilingualSnapshotWriteMiddleware);

  app.get(
    "/api/factory/bilingual-snapshots/diagnose",
    requireAuth,
    requireActionAccess("act_import_data"),
    async (req: Request, res: Response) => {
      try {
        const companyId = getFactoryCompanyId(req);
        if (!companyId) return res.status(403).json({ message: "Factory company access required" });
        return res.json(await buildFactoryBilingualSnapshotPlan(companyId));
      } catch (error) {
        logger.error("Failed to diagnose Factory bilingual snapshots", { error });
        return sendHttpError(res, error);
      }
    }
  );

  app.post(
    "/api/factory/bilingual-snapshots/backfill",
    requireAuth,
    requireActionAccess("act_import_data"),
    validateRequest(backfillInput),
    async (req: Request, res: Response) => {
      try {
        if (!isAdmin(req)) {
          return res.status(403).json({ message: "Admin authorization required" });
        }
        const companyId = getFactoryCompanyId(req);
        if (!companyId) return res.status(403).json({ message: "Factory company access required" });

        const apply = booleanValue(req.body?.apply);
        const includeFinalized = booleanValue(req.body?.includeFinalized);
        const overwrite = booleanValue(req.body?.overwrite);
        const plan = await buildFactoryBilingualSnapshotPlan(companyId);

        if (!apply) {
          return res.json({ dryRun: true, plan, options: { includeFinalized, overwrite } });
        }
        if (req.body?.confirmation !== "APPLY_ARABIC_SNAPSHOT_BACKFILL") {
          return res.status(400).json({
            message: "Confirmation is required before applying the snapshot backfill",
            requiredConfirmation: "APPLY_ARABIC_SNAPSHOT_BACKFILL",
            plan,
          });
        }

        const result = await db.transaction(async (tx) => {
          await tx.execute(sql`SELECT pg_advisory_xact_lock(7347, ${companyId})`);
          const before = await buildFactoryBilingualSnapshotPlan(companyId, tx);
          const applied = await applyFactoryBilingualSnapshotBackfill(companyId, { includeFinalized, overwrite }, tx);
          const after = await buildFactoryBilingualSnapshotPlan(companyId, tx);
          await writeAuditEvent(
            {
              action: "factory_bilingual_snapshot_backfill",
              entityType: "factory_bilingual_snapshot",
              entityId: companyId,
              companyId,
              userId: Number(req.session?.userId) || undefined,
              metadata: { includeFinalized, overwrite, before, applied, after },
            },
            tx
          );
          return { before, applied, after };
        });

        return res.json({ dryRun: false, ...result });
      } catch (error) {
        logger.error("Failed to backfill Factory bilingual snapshots", { error });
        return sendHttpError(res, error);
      }
    }
  );
}

function matchPathRule(requestPath: string, responseId: number | null) {
  const pathRules: Array<{ pattern: RegExp; key: keyof FactoryBilingualSnapshotScope }> = [
    { pattern: /^\/customer-orders\/(\d+)(?:\/|$)/, key: "orderId" },
    { pattern: /^\/customer-proformas\/(\d+)(?:\/|$)/, key: "proformaId" },
    { pattern: /^\/bales\/(\d+)(?:\/|$)/, key: "baleId" },
    { pattern: /^\/factory-pos\/sales\/(\d+)(?:\/|$)/, key: "posSaleId" },
    { pattern: /^\/invoice-loading(?:-sessions)?\/(\d+)(?:\/|$)/, key: "invoiceLoadingId" },
    { pattern: /^\/dispatch(?:-batches)?\/(\d+)(?:\/|$)/, key: "dispatchBatchId" },
    { pattern: /^\/bale-recode(?:-sessions)?\/(\d+)(?:\/|$)/, key: "recodeSessionId" },
  ];

  for (const rule of pathRules) {
    const match = requestPath.match(rule.pattern);
    const id = parseId(match?.[1]);
    if (id) return { [rule.key]: id } as FactoryBilingualSnapshotScope;
  }

  // Creation endpoints expose the newly-created resource id in their response.
  if (responseId) {
    if (requestPath === "/customer-orders" || requestPath === "/customer-orders-loading")
      return { orderId: responseId };
    if (requestPath === "/customer-proformas") return { proformaId: responseId };
    if (requestPath === "/bales") return { baleId: responseId };
  }

  return null;
}

// Extracted from ./loadingDispatchPoExportRoutes.ts
import { hasRolePermissionIgnoringCase } from "@shared/accessControlV2RolePermissions";
import type { Request, Response } from "express";
import { sql } from "drizzle-orm";
import { getFactoryAccessState } from "../../../../lib/factoryAccessControl";
import { parseId } from "../../../../lib/parseId";
import { resultRows } from "../../../../lib/queryResult";
import { logger } from "../../../../lib/logger";
import {
  TripPoExportError,
  type TripPoExportResult,
} from "../../../../services/factory/customer-orders/loading-dispatch-po-export-model/loadingDispatchPoExportModel";
import {
  findTripPoExportTx,
  loadPostedTripPoSourceTx,
  type TripPoScope,
} from "../../../../services/factory/customer-orders/loadingDispatchPoExportData";
import { sendHttpError } from "../../../../lib/httpHandlers";

export function fail(code: string, message: string, status = 400): never {
  throw new TripPoExportError(code, message, status);
}

export function sendFailure(res: Response, error: unknown) {
  if (error instanceof TripPoExportError) {
    return res.status(error.status).json({ code: error.code, message: error.message });
  }
  if ((error as { code?: string } | null)?.code === "42P01") {
    return res.status(503).json({
      code: "TRIP_FINANCIAL_SCHEMA_PENDING",
      message: "Trip PO export is unavailable until the final TablePlus financial SQL has been installed.",
    });
  }
  logger.error("Factory dispatch ERP PO export failed", { error });
  return sendHttpError(res, error, { code: "TRIP_PO_EXPORT_FAILED", message: "Unable to prepare the ERP PO workbook" });
}

export async function reqScope(req: Request): Promise<TripPoScope> {
  const state = await getFactoryAccessState(req);
  if (!state?.hasFactoryAccess || !hasRolePermissionIgnoringCase(state.role, "company.privileged")) {
    fail("TRIP_PO_EXPORT_ROLE_REQUIRED", "Only Admin, Owner or Developer may export trip supplier documents", 403);
  }
  const orderId = parseId(req.params.id);
  const dispatchId = parseId(req.params.dispatchId);
  if (orderId === null || dispatchId === null) fail("PO_ID_INVALID", "Invalid Factory loading or trip");
  return {
    companyId: state.companyId,
    orderId,
    dispatchId,
    userId: state.userId,
    username: req.session.username || state.userId,
  };
}

export function viewExport(p: TripPoExportResult) {
  return {
    poNumber: p.poNumber,
    containerNumber: p.containerNumber,
    supplierCode: p.supplierCode,
    sourceFingerprint: p.sourceFingerprint,
    exportFingerprint: p.exportFingerprint,
    revision: p.revision,
    articles: p.articles,
    rates: p.rates,
    charges: p.charges,
    goodsTotal: p.erpGoodsTotal,
    chargesTotal: p.erpChargesTotal,
    supplierInvoiceTotal: p.erpSupplierInvoiceTotal,
    factoryCustomerTotal: p.frozenFactoryCustomerTotal,
    rowCount: p.rows.length,
  };
}

export async function assertExportMigration(tx: Parameters<typeof loadPostedTripPoSourceTx>[0]) {
  const [probe] = resultRows(
    await tx.execute(sql`
    SELECT EXISTS (
      SELECT 1 FROM pg_indexes
       WHERE schemaname='public' AND tablename='factory_dispatch_trip_exports'
         AND indexname='factory_dispatch_trip_exports_financial_once_uq'
    ) AS ready
  `)
  );
  if (probe?.ready !== true) {
    fail(
      "TRIP_PO_EXPORT_SQL_PENDING",
      "Phase 5 TablePlus unique-export guard has not been installed. Export is disabled until the final SQL handoff.",
      503
    );
  }
}

export async function ensureExistingIsSame(
  prior: Awaited<ReturnType<typeof findTripPoExportTx>>,
  source: Awaited<ReturnType<typeof loadPostedTripPoSourceTx>>,
  data: TripPoExportResult
): Promise<boolean> {
  if (!prior) return false;
  if (
    prior.sourceFingerprint !== source.sourceFingerprint ||
    prior.revision !== source.revision ||
    prior.exportFingerprint !== data.exportFingerprint ||
    prior.poNumber !== data.poNumber ||
    prior.containerNumber !== data.containerNumber ||
    prior.supplierCode !== data.supplierCode
  ) {
    fail(
      "TRIP_PO_ALREADY_EXPORTED_DIFFERENT_CONTENT",
      "This truck already has a different ERP PO file. Download the original values instead; changes require an approved cross-company correction.",
      409
    );
  }
  return true;
}

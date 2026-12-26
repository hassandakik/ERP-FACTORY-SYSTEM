import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import type { Express, NextFunction, Request, Response } from "express";
import { and, eq, ilike } from "drizzle-orm";
import { accountingPostingRequests, salesItems } from "@shared/schema";
import { requireAuth, requireRole } from "../../auth";
import { db } from "../../db";
import { getErrorMessage, errorStatus } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { storage } from "../../storage";
import { getAccessibleCompanyIds } from "../../security/companyAccessBoundary";
import {
  getCompanyRequestRuntimeContext,
  runWithCompanyRequestRuntimeContext,
} from "../../services/security/companyRequestRuntimeContext";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../../services/security/databaseScopeRuntimeContext";
import {
  loadGoldenCoastSettlementForDelete,
  GOLDEN_COAST_POS_SETTLEMENT_SOURCE_TYPE,
  parseSettlementSourceId,
  isCashTransferRole,
} from "../../services/vouchers/loadGoldenCoastSettlementForDelete";
import { deleteGoldenCoastPosSettlement, isExactClientPrefix } from "./deleteGoldenCoastPosSettlement";
import { defined } from "@shared/defined";

type SettlementMarker = {
  id: number;
  companyId: number;
  voucherId: number;
  sourceId: string;
};

async function runWithAccessibleCompanyScope<T>(companyId: number, run: () => Promise<T>): Promise<T> {
  const requestContext = getCompanyRequestRuntimeContext();
  if (!requestContext) throw new Error("No company selected");

  const accessible = [...(await getAccessibleCompanyIds(requestContext.userId))];
  if (!accessible.includes(companyId)) throw new Error("Access denied: Voucher belongs to a different company");
  const authorizedCompanyIds = accessible.filter((id) => id !== companyId);

  return runWithCompanyRequestRuntimeContext({ ...requestContext, authorizedCompanyIds }, () =>
    runWithDatabaseScopeRuntimeContext(
      createTenantDatabaseScope(companyId, authorizedCompanyIds, "authorized-companies"),
      run
    )
  );
}

async function currentCompanySettlementMarkers(companyId: number, clientSaleId?: string): Promise<SettlementMarker[]> {
  const filters = [
    eq(accountingPostingRequests.companyId, companyId),
    eq(accountingPostingRequests.sourceType, GOLDEN_COAST_POS_SETTLEMENT_SOURCE_TYPE),
  ];
  if (clientSaleId) filters.push(ilike(accountingPostingRequests.sourceId, `${clientSaleId}:%`));

  const rows = await db
    .select({
      id: accountingPostingRequests.id,
      companyId: accountingPostingRequests.companyId,
      voucherId: accountingPostingRequests.voucherId,
      sourceId: accountingPostingRequests.sourceId,
    })
    .from(accountingPostingRequests)
    .where(and(...filters));

  return rows
    .map((row) => ({
      id: Number(row.id),
      companyId: Number(row.companyId),
      voucherId: Number(row.voucherId),
      sourceId: String(row.sourceId),
    }))
    .filter((row) => !clientSaleId || isExactClientPrefix(row.sourceId, clientSaleId));
}

function sourceSaleAnchor(markers: SettlementMarker[], clientSaleId: string) {
  return (
    markers
      .map((marker) => ({ marker, parsed: parseSettlementSourceId(marker.sourceId) }))
      // Any surviving settlement marker proves the source-sale lifecycle.
      // This matters after an admin has already removed the cash pair and
      // only a payable reclassification marker remains.
      .find((item) => item.parsed?.clientSaleId === clientSaleId) ?? null
  );
}

async function handleGoldenCoastPosDelete(req: Request, res: Response, next: NextFunction): Promise<void> {
  const startedAt = Date.now();
  const voucherId = Number(req.params.id);
  const companyId = Number(req.session.currentCompanyId ?? 0);
  const userId = req.session.userId;

  if (!Number.isInteger(voucherId) || voucherId <= 0) {
    res.status(400).json({ message: "Invalid voucher ID" });
    return;
  }
  if (!Number.isInteger(companyId) || companyId <= 0) {
    sendNoCompanySelected(res);
    return;
  }

  try {
    const voucher = await storage.getVoucherById(voucherId);
    if (!voucher) {
      res.status(404).json({ message: "Voucher not found" });
      return;
    }
    if (voucher.companyId !== companyId) {
      res.status(403).json({ message: "Access denied: Voucher belongs to a different company" });
      return;
    }

    const saleRows = await db
      .select({ id: salesItems.id })
      .from(salesItems)
      .where(eq(salesItems.voucherId, voucherId))
      .limit(1);
    const possibleSourceClientSaleId = String(voucher.clientSaleId ?? "").trim();
    const resolveSourceSaleCandidate = () =>
      saleRows.length > 0 &&
      possibleSourceClientSaleId.length > 0 &&
      (voucher.voucherType === "Receipt" || voucher.voucherType === "Sales") &&
      !voucher.optional;
    const sourceSaleCandidate = resolveSourceSaleCandidate();
    const currentMarkers = await currentCompanySettlementMarkers(
      companyId,
      sourceSaleCandidate ? possibleSourceClientSaleId : undefined
    );
    const { selectedMarker, sourceAnchor, manualCashTransferDelete, sourcePosDelete } = resolveSourceAnchor(
      currentMarkers,
      voucherId,
      sourceSaleCandidate,
      possibleSourceClientSaleId
    );

    // This route only shadows the generic deletion path for the linked Golden
    // Coast cash-settlement lifecycle. Everything else keeps its existing route.
    if (!manualCashTransferDelete && !sourcePosDelete) {
      next();
      return;
    }

    const anchorMarker = defined(
      manualCashTransferDelete ? selectedMarker : sourceAnchor?.marker,
      "Golden Coast settlement anchor marker"
    );
    const anchor = defined(parseSettlementSourceId(anchorMarker.sourceId), "parsed settlement anchor");
    const clientSaleId = anchor.clientSaleId;

    const deletion = await runWithAccessibleCompanyScope(companyId, async () => {
      const goldenCoastSettlementForDeleteResult = await loadGoldenCoastSettlementForDelete(
        clientSaleId,
        manualCashTransferDelete,
        anchor,
        companyId
      );
      const { pairCompanyIds } = goldenCoastSettlementForDeleteResult;

      return deleteGoldenCoastPosSettlement(
        { pairCompanyIds },
        voucherId,
        companyId,
        clientSaleId,
        sourcePosDelete,
        anchor,
        req,
        userId
      );
    });

    logger.info("Golden Coast POS linked deletion succeeded", {
      module: "vouchers",
      action: sourcePosDelete ? "deleteGoldenCoastPosAndSettlement" : "deleteGoldenCoastCashSettlement",
      userId,
      companyId,
      voucherId,
      clientSaleId,
      linkedVoucherIds: deletion.linkedVoucherIds,
      replayed: deletion.replayed,
      durationMs: Date.now() - startedAt,
    });

    res.json({
      message: sourcePosDelete
        ? "POS sale and linked intercompany cash transfer deleted successfully"
        : "Intercompany cash transfer deleted successfully",
      replayed: deletion.replayed,
      linkedVoucherIds: deletion.linkedVoucherIds,
    });
  } catch (error: unknown) {
    logger.error("Golden Coast POS linked deletion failed", {
      module: "vouchers",
      action: "deleteGoldenCoastPosLinked",
      userId,
      companyId,
      voucherId,
      durationMs: Date.now() - startedAt,
      error,
    });
    res.status(errorStatus(error)).json({ message: getErrorMessage(error) });
  }
}

export function registerGoldenCoastPosSettlementDeleteRoute(app: Express): void {
  app.delete(
    "/api/vouchers/:id",
    requireAuth,
    requireRole("Admin"),
    (req, res, next) => void handleGoldenCoastPosDelete(req, res, next)
  );
}

function resolveSourceAnchor(
  currentMarkers: SettlementMarker[],
  voucherId: number,
  sourceSaleCandidate: boolean,
  possibleSourceClientSaleId: string
) {
  const selectedMarker = currentMarkers.find((marker) => marker.voucherId === voucherId) ?? null;
  const selectedMarkerSource = selectedMarker ? parseSettlementSourceId(selectedMarker.sourceId) : null;
  const sourceAnchor = sourceSaleCandidate ? sourceSaleAnchor(currentMarkers, possibleSourceClientSaleId) : null;

  const manualCashTransferDelete = Boolean(selectedMarkerSource && isCashTransferRole(selectedMarkerSource.role));
  const sourcePosDelete = Boolean(sourceSaleCandidate && sourceAnchor);
  return { selectedMarker, sourceAnchor, manualCashTransferDelete, sourcePosDelete };
}

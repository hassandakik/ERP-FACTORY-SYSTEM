/**
 * fiscalTransferRoutes: StockTransferRead endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Express, Request, Response } from "express";
import { getErrorMessage, sendHttpError } from "../../lib/httpHandlers";
import { db } from "../../db";
import { storage } from "../../storage";
import { requireAuth } from "../../auth";
import { logger } from "../../lib/logger";
import { readChargeLifecycleDetail } from "./stockTransferChargeLifecycleRoute";
import { vouchers } from "@shared/schema";
import { eq, and, isNull } from "drizzle-orm";
import { registerFinancialSalesRoutes } from "../financialSalesRoutes";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import { posDaybookTransferText } from "@shared/posDaybookTransferText";
import { requirePermission } from "../../lib/permissionMiddleware";
import { requireStockTransferHistoryView } from "../../services/security/stockTransferHistoryViewPolicy";
import {
  getPosDaybookLocations,
  getPosTransferScope,
  getPosTransferScopes,
  posTransferVisibleItems,
} from "../../services/pos/posDaybookTransferAccess";
import {
  listStockTransferVouchers,
  loadLocationNames,
  loadTransferItems,
  transferListRow,
  transferLocationIds,
  type TransferListContext,
} from "../../services/fiscal-transfers/stockTransferListRows";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import { readVoucherEditVersionForClient } from "../../services/accounting/voucher/voucherEditVersion";

async function listStockTransfers(req: Request, res: Response) {
  try {
    const companyId = req.session.currentCompanyId;
    if (!companyId) return sendNoCompanySelected(res);

    const startDate = req.query.startDate ? String(req.query.startDate) : null;
    const endDate = req.query.endDate ? String(req.query.endDate) : null;

    // Fetch all stock transfer vouchers for this company via vouchers join
    const rows = await listStockTransferVouchers(companyId, startDate, endDate);

    if (rows.length === 0) return res.json([]);

    // Batch-fetch location names
    const locationIds = transferLocationIds(rows);
    const access = await getActiveCompanyPermissionContext(req);
    const isPosUserList = hasRolePermission(access.role, "pos.terminal");
    const assignedLocations = isPosUserList
      ? await getPosDaybookLocations(access, "orders")
      : new Map<number, string>();
    const transferScopes = isPosUserList
      ? await getPosTransferScopes(
          companyId,
          rows.map((row) => row.voucherId),
          assignedLocations,
          "orders"
        )
      : new Map();
    for (const locationId of assignedLocations.keys()) locationIds.add(locationId);

    const locationMap = await loadLocationNames(companyId, locationIds);
    const { itemsByTransfer, stockItemMap } = await loadTransferItems(
      companyId,
      rows.map((r) => r.transferId)
    );

    const context: TransferListContext = {
      isPosUserList,
      transferScopes,
      locationMap,
      itemsByTransfer,
      stockItemMap,
    };
    const allResult = rows.map((r) => transferListRow(context, r));

    const result = isPosUserList ? allResult.filter((row) => transferScopes.has(row.voucherId)) : allResult;

    res.json(result);
  } catch (error: unknown) {
    sendHttpError(res, error);
  }
}

export function registerStockTransferReadRoutes(app: Express) {
  registerFinancialSalesRoutes(app);

  app.get(
    "/api/stock-transfers/list",
    requireAuth,
    requirePermission("mod_inventory"),
    requireStockTransferHistoryView,
    (req, res) => listStockTransfers(req, res)
  );

  // Stock Transfers - GET endpoint
  app.get("/api/stock-transfers", requireAuth, async (req, res) => {
    try {
      const voucherId = req.query.voucherId ? parseInt(req.query.voucherId as string) : null;

      if (!voucherId) {
        return res.status(400).json({ message: "voucherId query parameter is required" });
      }

      const access = await getActiveCompanyPermissionContext(req);
      // Read first: a write during this read makes the edit stale instead of silently lost.
      const editVersion = await readVoucherEditVersionForClient(voucherId, access.companyId);
      const transfer = await storage.getStockTransferByVoucherId(voucherId);
      if (!transfer) return res.status(404).json({ message: posDaybookTransferText.notFound });
      const [voucher] = await db
        .select({ id: vouchers.id })
        .from(vouchers)
        .where(and(eq(vouchers.id, voucherId), eq(vouchers.companyId, access.companyId), isNull(vouchers.deletedAt)))
        .limit(1);
      if (!voucher) return res.status(404).json({ message: posDaybookTransferText.notFound });
      if (!hasRolePermission(access.role, "pos.terminal")) {
        const detail = await readChargeLifecycleDetail(req, transfer.id, voucherId, access.role, access.userId);
        return res.json({ ...transfer, ...detail, editVersion });
      }
      const scope = await getPosTransferScope(access, voucherId, "orders");
      if (!scope) return res.status(404).json({ message: posDaybookTransferText.notFound });
      return res.json({
        id: transfer.id,
        voucherId: transfer.voucherId,
        sourceLocationId: scope.displayLocationId,
        destinationLocationId: transfer.destinationLocationId,
        notes: transfer.notes,
        inventoryApplied: transfer.inventoryApplied,
        editVersion,
        items: posTransferVisibleItems(transfer.items, scope).map((item) => ({
          id: item.id,
          stockItemId: item.stockItemId,
          sourceLocationId: item.sourceLocationId,
          quantity: item.quantity,
        })),
      });
    } catch (error: unknown) {
      logger.error("[Stock Transfer GET] Error:", { error: getErrorMessage(error) });
      sendHttpError(res, error);
    }
  });
}

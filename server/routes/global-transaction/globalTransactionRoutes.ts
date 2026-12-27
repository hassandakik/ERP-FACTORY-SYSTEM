import { sendGlobalDaybookVoucherPreview } from "./globalDaybookVoucherPreview";
import { parseId } from "../../lib/parseId";
import { logger } from "../../lib/logger";
import { requireNonPOS } from "../../auth";
import type { Express, RequestHandler } from "express";
import { assertCompanyAccess, sendCompanyAccessError } from "../../security/companyAccessBoundary";
import { loadGlobalVoucherViewEntries, resolveGlobalCompanyScope } from "./loadGlobalVoucherViewEntries";
import {
  findVoucherDetailHeader,
  loadAdjustmentViewRows,
  loadPurchaseViewEntries,
  loadVoucherDetailEntries,
} from "../../services/global-transaction/globalTransactionDetailQueries";

export function registerGlobalTransactionRoutes(app: Express, requireAuth: RequestHandler) {
  // The central global-transaction router, registered earlier by FactoryRoutes,
  // owns the collection and voucher-type GET routes. This module only owns
  // voucher detail and entry views.
  app.get("/api/global/transactions/:voucherId/detail", requireAuth, requireNonPOS, async (req, res) => {
    try {
      const { userId } = await resolveGlobalCompanyScope(req);
      const voucherId = parseId(req.params.voucherId);
      if (voucherId === null) return res.status(400).json({ message: "Invalid id" });
      if (isNaN(voucherId)) return res.status(400).json({ message: "Invalid voucher ID" });

      const voucher = await findVoucherDetailHeader(voucherId);

      if (!voucher) return res.status(404).json({ message: "Voucher not found" });
      await assertCompanyAccess(userId, voucher.companyId);
      if (req.query.daybook === "1") {
        return await sendGlobalDaybookVoucherPreview(req, res, voucherId, voucher.companyId, userId);
      }

      const entries = await loadVoucherDetailEntries(voucherId);

      return res.json({ voucher, entries });
    } catch (err) {
      logger.error("[GlobalTransactions/detail]", { error: err });
      return sendCompanyAccessError(res, err);
    }
  });

  // GET /api/global/transactions/:voucherId/view-entries
  // Returns rich entries (items for Sales/Purchase/StockTransfer/Mixed) after
  // checking the voucher's company scope.
  app.get("/api/global/transactions/:voucherId/view-entries", requireAuth, requireNonPOS, async (req, res) => {
    try {
      const globalVoucherViewEntriesResult = await loadGlobalVoucherViewEntries(req, res);
      if (globalVoucherViewEntriesResult.done) return globalVoucherViewEntriesResult.value;
      const { voucherId, type, entries } = globalVoucherViewEntriesResult;

      // Production / Consumption / Mixed
      if (type === "Production" || type === "Consumption" || type === "Mixed") {
        const adjustmentRows = await loadAdjustmentViewRows(voucherId, type);
        if (adjustmentRows) return res.json(adjustmentRows);
      }

      // Purchase: return base entries + PO line items + enriched PO header
      if (type === "Purchase") {
        const purchaseView = await loadPurchaseViewEntries(voucherId, entries);
        if (purchaseView) return res.json(purchaseView);
      }

      // Default: return base entries
      return res.json(entries);
    } catch (err) {
      logger.error("[GlobalTransactions/view-entries]", { error: err });
      return sendCompanyAccessError(res, err);
    }
  });
}

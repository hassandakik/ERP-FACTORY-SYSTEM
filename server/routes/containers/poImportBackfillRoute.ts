import type { Express } from "express";

import { requireAuth } from "../../auth";
import { validateRequest } from "../../lib/validateRequest";
import { poImportBackfillInput } from "./purchaseOrderRouteSchemas";

import { storage } from "../../storage";
import { logger } from "../../lib/logger";
import { sendHttpError } from "../../lib/httpHandlers";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import { backfillPoImport } from "../../services/containers/backfillPoImport";

/** The company's "PURCHASES" expense ledger account, created when it does not exist yet. */
async function purchasesLedgerAccount(companyId: number) {
  let purchasesAccount = await storage.getLedgerAccountByCode("PURCHASES", companyId);
  if (!purchasesAccount) {
    purchasesAccount = await storage.createLedgerAccount({
      companyId,
      code: "PURCHASES",
      name: "Purchases",
      accountType: "Expense",
      openingBalance: "0",
      openingBalanceSide: "Dr",
      active: true,
    });
  }
  return purchasesAccount;
}

/**
 * POST /api/po-import/backfill — a one-off repair endpoint that creates the
 * missing purchase voucher, and its two entries, for every purchase order
 * imported before vouchers were written automatically.
 *
 * It has nothing to do with freight; it sat in containerFreightWriteRoutes only
 * because that is where the PO writes happened to live. Registered from the same
 * point in the same order, so config/route-manifest.json is unchanged.
 */
export function registerPoImportBackfillRoute(app: Express) {
  app.post("/api/po-import/backfill", requireAuth, validateRequest(poImportBackfillInput), async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) {
        return sendNoCompanySelected(res);
      }

      // Get all POs without voucher IDs
      const allPOs = await storage.getAllPurchaseOrders(companyId);
      const posWithoutVouchers = allPOs.filter((po) => !po.voucherId);

      if (posWithoutVouchers.length === 0) {
        return res.json({
          message: "No POs need backfilling",
          count: 0,
        });
      }

      // Get or create "Purchases" ledger account for double-entry bookkeeping
      const purchasesAccount = await purchasesLedgerAccount(companyId);

      // Get all containers to lookup import dates
      const allContainers = await storage.getAllContainers(companyId);
      const containerMap = new Map(allContainers.map((c) => [c.id, c]));

      let backfilledCount = 0;

      for (const po of posWithoutVouchers) {
        const container = containerMap.get(po.containerId);
        if (!container) continue;
        const backfillSupplier = po.supplierId ? await storage.getSupplierById(po.supplierId) : null;

        // Create voucher for this PO with double-entry bookkeeping
        await backfillPoImport({ po, container, companyId, backfillSupplier, purchasesAccount });

        backfilledCount++;
      }

      res.json({
        message: "Backfill completed successfully",
        count: backfilledCount,
      });
    } catch (error: unknown) {
      logger.error("Backfill error:", { error: error });
      sendHttpError(res, error);
    }
  });
}

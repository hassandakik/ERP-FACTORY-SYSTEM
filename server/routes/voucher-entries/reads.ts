import { sendCanonicalVoucherView } from "./sendCanonicalVoucherView";
/**
 * voucherEntryRoutes: VoucherEntryRead endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { storage } from "../../storage";
import { requireAuth } from "../../auth";

export function registerVoucherEntryReadRoutes(app: Express) {
  app.get("/api/vouchers/:id/entries", requireAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) {
        return res.status(400).json({ message: "Invalid voucher ID" });
      }

      // Verify voucher exists and belongs to current company
      const voucher = await storage.getVoucherById(id);
      if (!voucher) {
        return res.status(404).json({ message: "Voucher not found" });
      }

      if (voucher.companyId !== req.session.currentCompanyId) {
        return res.status(403).json({
          message: "Access denied: Voucher belongs to a different company",
        });
      }

      // Use storage method to get entries with account names from joins
      const entries = await storage.getVoucherEntriesByVoucher(id);

      // Transform entries to include accountType for the Daybook editor
      const transformedEntries = entries.map((entry) => {
        let accountType: "ledger" | "bank" | "supplier" | "factorySupplier" | "employee" | "fixedAsset" | "customer" =
          "ledger";
        let accountId = entry.ledgerAccountId;

        if (entry.bankAccountId) {
          accountType = "bank";
          accountId = entry.bankAccountId;
        } else if (entry.supplierId) {
          accountType = "supplier";
          accountId = entry.supplierId;
        } else if (entry.factorySupplierId) {
          accountType = "factorySupplier";
          accountId = entry.factorySupplierId;
        } else if (entry.employeeId) {
          accountType = "employee";
          accountId = entry.employeeId;
        } else if (entry.fixedAssetId) {
          accountType = "fixedAsset";
          accountId = entry.fixedAssetId;
        } else if (entry.customerId) {
          accountType = "customer";
          accountId = entry.customerId;
        }

        return {
          ...entry,
          accountType,
          accountId: accountId || 0,
        };
      });

      res.json(transformedEntries);
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  app.get("/api/vouchers/:id/view-entries", requireAuth, async (req, res) => {
    try {
      return await sendCanonicalVoucherView(
        {
          id: parseInt(req.params.id),
          companyId: req.session.currentCompanyId,
          role: req.session.currentRole,
          userId: req.user?.id ? String(req.user.id) : undefined,
        },
        res
      );
    } catch (error: unknown) {
      return res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}

/**
 * voucherEntryRoutes: VoucherEntryRead endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { db } from "../../db";
import { storage } from "../../storage";
import { requireAuth } from "../../auth";
import { stockItems, stockTransferVouchers, stockTransferItems, locations } from "@shared/schema";
import { eq, inArray } from "drizzle-orm";
import { loadVoucherViewEntries } from "./loadVoucherViewEntries";
import { loadVoucherViewLineItems } from "./loadVoucherViewLineItems";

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

  // Get voucher entries with full details for viewing (includes account names and stock items)
  app.get("/api/vouchers/:id/view-entries", requireAuth, async (req, res) => {
    try {
      const voucherViewEntriesResult = await loadVoucherViewEntries(req, res);
      if (voucherViewEntriesResult.done) return voucherViewEntriesResult.value;
      const { id, voucher, entries } = voucherViewEntriesResult;

      const voucherViewLineItemsResult = await loadVoucherViewLineItems({ voucher, id, entries }, req, res);
      if (voucherViewLineItemsResult.done) return voucherViewLineItemsResult.value;
      const { isPOSUser } = voucherViewLineItemsResult;

      // For Stock Transfer vouchers, get stock transfer items
      if (
        voucher.voucherType === "Stock Transfer" ||
        voucher.voucherType === "StockTransfer" ||
        voucher.voucherType === "Transfer"
      ) {
        const transferVoucher = await db.query.stockTransferVouchers.findFirst({
          where: eq(stockTransferVouchers.voucherId, id),
        });

        if (transferVoucher) {
          const transferItemsList = await db
            .select({
              id: stockTransferItems.id,
              transferId: stockTransferItems.transferId,
              stockItemId: stockTransferItems.stockItemId,
              sourceLocationId: stockTransferItems.sourceLocationId,
              quantity: stockTransferItems.quantity,
              rate: stockTransferItems.rate,
              totalAmount: stockTransferItems.totalAmount,
              stockItemName: stockItems.name,
              stockItemCode: stockItems.code,
            })
            .from(stockTransferItems)
            .leftJoin(stockItems, eq(stockTransferItems.stockItemId, stockItems.id))
            .where(eq(stockTransferItems.transferId, transferVoucher.id));

          if (transferItemsList.length > 0) {
            // Collect all location IDs we need to resolve
            const locationIdSet = new Set<number>();
            if (transferVoucher.sourceLocationId) locationIdSet.add(transferVoucher.sourceLocationId);
            for (const item of transferItemsList) {
              if (item.sourceLocationId) locationIdSet.add(item.sourceLocationId);
            }
            const locationIds = Array.from(locationIdSet);
            const locationRows =
              locationIds.length > 0
                ? await db
                    .select({ id: locations.id, name: locations.name })
                    .from(locations)
                    .where(inArray(locations.id, locationIds))
                : [];
            const locationMap = new Map(locationRows.map((l) => [l.id, l.name]));
            const transferSourceName = transferVoucher.sourceLocationId
              ? (locationMap.get(transferVoucher.sourceLocationId) ?? "")
              : "";

            const itemsWithDetails = transferItemsList.map((item) => {
              const itemSourceName = item.sourceLocationId
                ? (locationMap.get(item.sourceLocationId) ?? transferSourceName)
                : transferSourceName;
              return {
                id: item.id,
                voucherId: id,
                stockItemId: item.stockItemId,
                stockItemName: item.stockItemName || "Unknown Item",
                stockItemCode: item.stockItemCode || "-",
                quantity: item.quantity,
                rate: isPOSUser ? null : item.rate,
                debitAmount: "0",
                creditAmount: isPOSUser ? "0" : item.totalAmount,
                narration: isPOSUser
                  ? `Transfer of ${item.quantity} x ${item.stockItemName || "Unknown Item"}`
                  : `Transfer of ${item.quantity} x ${item.stockItemName || "Unknown Item"} @ ${item.rate}`,
                accountName: item.stockItemName || "Unknown Item",
                accountCode: item.stockItemCode || "-",
                isStockItem: true,
                totalAmount: isPOSUser ? null : item.totalAmount,
                sourceLocationName: itemSourceName,
              };
            });
            return res.json(itemsWithDetails);
          }
          // stockTransferVouchers record exists but no items — return empty array
          // (do NOT fall through to generic financial entries which show as 0-qty rows)
          return res.json([]);
        }
        // No stockTransferVouchers record found for this voucher — return empty array
        return res.json([]);
      }

      // SECURITY: Final fallback redaction for POS users - ensure no cost data leaks
      if (isPOSUser) {
        const redactedFallbackEntries = entries.map((entry: Record<string, unknown>) => ({
          ...entry,
          debitAmount: "0",
          creditAmount: "0",
          narration: entry.accountName || "Account entry",
        }));
        return res.json(redactedFallbackEntries);
      }

      res.json(entries);
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}

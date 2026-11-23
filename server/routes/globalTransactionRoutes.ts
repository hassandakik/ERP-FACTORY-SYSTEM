import { parseId } from "../lib/parseId";
import { logger } from "../lib/logger";
import { requireNonPOS } from "../auth";
import type { Express, RequestHandler } from "express";
import { db } from "../db";
import {
  vouchers,
  voucherEntries,
  ledgerAccounts,
  companies,
  stockItems,
  stockAdjustmentVouchers,
  stockAdjustmentItems,
  purchaseOrders,
  poLineItems,
  suppliers,
  containers,
  customers,
  bankAccounts,
  employees,
  fixedAssets,
  factorySuppliers,
} from "../../shared/schema";
import { eq } from "drizzle-orm";
import { assertCompanyAccess, sendCompanyAccessError } from "../security/companyAccessBoundary";
import { toMoney } from "../lib/money";
import {
  handleGetGlobalTransactionsVoucherIdViewEntriesStep1,
  resolveGlobalCompanyScope,
} from "./handleGetGlobalTransactionsVoucherIdViewEntriesStep1";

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

      const [voucher] = await db
        .select({
          id: vouchers.id,
          companyId: vouchers.companyId,
          companyName: companies.name,
          voucherNumber: vouchers.voucherNumber,
          voucherType: vouchers.voucherType,
          voucherDate: vouchers.voucherDate,
          totalAmount: vouchers.totalAmount,
          currency: vouchers.currency,
          optional: vouchers.optional,
          description: vouchers.description,
        })
        .from(vouchers)
        .innerJoin(companies, eq(companies.id, vouchers.companyId))
        .where(eq(vouchers.id, voucherId));

      if (!voucher) return res.status(404).json({ message: "Voucher not found" });
      await assertCompanyAccess(userId, voucher.companyId);

      const entriesRaw = await db
        .select({
          id: voucherEntries.id,
          ledgerAccountId: voucherEntries.ledgerAccountId,
          bankAccountId: voucherEntries.bankAccountId,
          fixedAssetId: voucherEntries.fixedAssetId,
          supplierId: voucherEntries.supplierId,
          employeeId: voucherEntries.employeeId,
          factorySupplierId: voucherEntries.factorySupplierId,
          customerId: voucherEntries.customerId,
          ledgerName: ledgerAccounts.name,
          bankName: bankAccounts.name,
          fixedAssetName: fixedAssets.name,
          supplierName: suppliers.legalName,
          employeeFirst: employees.firstName,
          employeeLast: employees.lastName,
          factorySupplierName: factorySuppliers.name,
          customerName: customers.legalName,
          debitAmount: voucherEntries.debitAmount,
          creditAmount: voucherEntries.creditAmount,
          narration: voucherEntries.narration,
        })
        .from(voucherEntries)
        .leftJoin(ledgerAccounts, eq(ledgerAccounts.id, voucherEntries.ledgerAccountId))
        .leftJoin(bankAccounts, eq(bankAccounts.id, voucherEntries.bankAccountId))
        .leftJoin(fixedAssets, eq(fixedAssets.id, voucherEntries.fixedAssetId))
        .leftJoin(suppliers, eq(suppliers.id, voucherEntries.supplierId))
        .leftJoin(employees, eq(employees.id, voucherEntries.employeeId))
        .leftJoin(factorySuppliers, eq(factorySuppliers.id, voucherEntries.factorySupplierId))
        .leftJoin(customers, eq(customers.id, voucherEntries.customerId))
        .where(eq(voucherEntries.voucherId, voucherId))
        .orderBy(voucherEntries.id);

      const entries = entriesRaw.map((e) => {
        const employeeName =
          e.employeeFirst && e.employeeLast
            ? `${e.employeeFirst} ${e.employeeLast}`.trim()
            : e.employeeFirst || e.employeeLast || null;
        return {
          ...e,
          accountName:
            e.ledgerName ||
            e.bankName ||
            e.fixedAssetName ||
            e.supplierName ||
            employeeName ||
            e.factorySupplierName ||
            e.customerName ||
            null,
        };
      });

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
      const step1Result = await handleGetGlobalTransactionsVoucherIdViewEntriesStep1(req, res);
      if (step1Result.done) return step1Result.value;
      const { voucherId, type, entries } = step1Result;

      // Production / Consumption / Mixed
      if (type === "Production" || type === "Consumption" || type === "Mixed") {
        const av = await db.query.stockAdjustmentVouchers.findFirst({
          where: eq(stockAdjustmentVouchers.voucherId, voucherId),
        });
        if (av) {
          const items = await db
            .select({
              id: stockAdjustmentItems.id,
              adjustmentId: stockAdjustmentItems.adjustmentId,
              stockItemId: stockAdjustmentItems.stockItemId,
              quantity: stockAdjustmentItems.quantity,
              rate: stockAdjustmentItems.rate,
              totalAmount: stockAdjustmentItems.totalAmount,
              stockItemName: stockItems.name,
              stockItemCode: stockItems.code,
            })
            .from(stockAdjustmentItems)
            .leftJoin(stockItems, eq(stockAdjustmentItems.stockItemId, stockItems.id))
            .where(eq(stockAdjustmentItems.adjustmentId, av.id));
          if (items.length > 0) {
            return res.json(
              items.map((item) => {
                const qty = toMoney(item.quantity).toNumber();
                const isProduction = type === "Production" || (type === "Mixed" && qty > 0);
                const label = type === "Mixed" ? (qty > 0 ? "Production" : "Consumption") : type;
                return {
                  id: item.id,
                  voucherId,
                  stockItemId: item.stockItemId,
                  stockItemName: item.stockItemName || "Unknown Item",
                  stockItemCode: item.stockItemCode || "-",
                  quantity: item.quantity,
                  rate: item.rate,
                  totalAmount: item.totalAmount,
                  debitAmount: isProduction ? item.totalAmount : "0",
                  creditAmount: isProduction ? "0" : item.totalAmount,
                  accountName: item.stockItemName || "Unknown Item",
                  isStockItem: true,
                  adjustmentType: label,
                };
              })
            );
          }
        }
      }

      // Purchase: return base entries + PO line items + enriched PO header
      if (type === "Purchase") {
        const [po] = await db
          .select({
            id: purchaseOrders.id,
            poNumber: purchaseOrders.poNumber,
            supplierId: purchaseOrders.supplierId,
            containerId: purchaseOrders.containerId,
            currency: purchaseOrders.currency,
            itemsTotal: purchaseOrders.itemsTotal,
            freight: purchaseOrders.freight,
            fumigation: purchaseOrders.fumigation,
            surcharge: purchaseOrders.surcharge,
            documentCharges: purchaseOrders.documentCharges,
            otherCharges: purchaseOrders.otherCharges,
            discount: purchaseOrders.discount,
            status: purchaseOrders.status,
          })
          .from(purchaseOrders)
          .where(eq(purchaseOrders.voucherId, voucherId));
        if (po) {
          const [supplier] = await db
            .select({ legalName: suppliers.legalName })
            .from(suppliers)
            .where(eq(suppliers.id, po.supplierId));
          const [container] = await db
            .select({ containerNumber: containers.containerNumber })
            .from(containers)
            .where(eq(containers.id, po.containerId));

          const lines = await db
            .select({
              id: poLineItems.id,
              poId: poLineItems.poId,
              stockItemId: poLineItems.stockItemId,
              itemName: poLineItems.itemName,
              quantity: poLineItems.quantity,
              rate: poLineItems.rate,
              lineTotal: poLineItems.lineTotal,
              stockItemName: stockItems.name,
              stockItemCode: stockItems.code,
            })
            .from(poLineItems)
            .leftJoin(stockItems, eq(poLineItems.stockItemId, stockItems.id))
            .where(eq(poLineItems.poId, po.id));

          const lineRows = lines.map((l) => ({
            id: l.id,
            voucherId,
            isPurchaseItem: true,
            stockItemId: l.stockItemId,
            stockItemName: l.stockItemName || l.itemName,
            accountName: l.stockItemName || l.itemName,
            quantity: l.quantity,
            rate: l.rate,
            totalAmount: l.lineTotal,
            debitAmount: l.lineTotal,
            creditAmount: "0",
            isStockItem: true,
          }));

          const purchaseOrderEnriched = {
            id: po.id,
            poNumber: po.poNumber,
            supplierId: po.supplierId,
            supplierName: supplier?.legalName || "Unknown Supplier",
            containerId: po.containerId,
            containerNumber: container?.containerNumber || "",
            currency: po.currency,
            itemsTotal: po.itemsTotal,
            freight: po.freight,
            fumigation: po.fumigation,
            surcharge: po.surcharge,
            documentCharges: po.documentCharges,
            otherCharges: po.otherCharges,
            discount: po.discount,
            status: po.status,
          };

          // Combine: ledger entries + line items as a single array (mirrors /api/vouchers/:id/view-entries)
          return res.json({
            entries: [...entries, ...lineRows],
            purchaseOrder: purchaseOrderEnriched,
            items: lineRows,
          });
        }
      }

      // Default: return base entries
      return res.json(entries);
    } catch (err) {
      logger.error("[GlobalTransactions/view-entries]", { error: err });
      return sendCompanyAccessError(res, err);
    }
  });
}

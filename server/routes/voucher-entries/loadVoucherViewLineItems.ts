// Extracted from ./reads.ts
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { db } from "../../db";
import { storage } from "../../storage";
import { stockItems, stockAdjustmentVouchers, stockAdjustmentItems, purchaseOrders } from "@shared/schema";
import { and, eq, sql } from "drizzle-orm";
import { historicalLegacyPurchaseJoin } from "../../services/intercompany/historicalPurchaseDaybook";
import { resolvePurchaseOrderDestination } from "../../services/intercompany/purchaseOrderDestination";
import { toMoney } from "../../lib/money";
import type { loadVoucherViewEntries, VoucherViewResponder } from "./loadVoucherViewEntries";

export async function loadVoucherViewLineItems(
  {
    voucher,
    id,
    entries,
  }: Pick<Extract<Awaited<ReturnType<typeof loadVoucherViewEntries>>, { done: false }>, "voucher" | "id" | "entries">,
  userRole: string | undefined,
  res: VoucherViewResponder
) {
  // Check if user is a POS role (should not see cost prices)
  const isPOSUser = hasRolePermission(userRole, "pos.terminal");

  // For Purchase vouchers, get purchase order line items
  if (voucher.voucherType === "Purchase") {
    // Resolve only the purchase order linked to this voucher instead of loading
    // every purchase order for the company.
    const directPurchaseOrder = await db.query.purchaseOrders.findFirst({
      where: and(eq(purchaseOrders.voucherId, id), eq(purchaseOrders.companyId, voucher.companyId)),
    });
    // A historical migration preserved the old voucher and moved the PO link
    // to the canonical conversion purchase. Resolve it for read-only details.
    const purchaseOrder = directPurchaseOrder ?? (await historicalOriginalPurchaseOrder(id, voucher.companyId));

    if (purchaseOrder) {
      const lineItems = await storage.getLineItemsByPO(purchaseOrder.id);

      if (lineItems.length > 0) {
        // Supplier and container are independent references; resolve them together.
        const [supplier, container, destination] = await Promise.all([
          storage.getSupplierById(purchaseOrder.supplierId),
          storage.getContainerById(purchaseOrder.containerId),
          resolvePurchaseOrderDestination(purchaseOrder.id, purchaseOrder.companyId, purchaseOrder.containerId),
        ]);
        const supplierName = supplier?.legalName || "Unknown Supplier";
        const supplierCode = supplier?.code || "";
        const containerNumber = container?.containerNumber || "";

        const itemsWithDetails = lineItems.map((item: Record<string, unknown>) => ({
          id: item.id,
          voucherId: id,
          purchaseOrderId: purchaseOrder.id,
          stockItemId: item.stockItemId,
          stockItemName: item.stockItemName || item.itemName || "Unknown Item",
          stockItemCode: item.stockItemCode || "-",
          quantity: item.quantity,
          // SECURITY: Redact cost prices for POS users
          rate: isPOSUser ? null : item.rate,
          totalAmount: isPOSUser ? null : item.lineTotal || item.totalCost,
          debitAmount: isPOSUser ? "0" : item.lineTotal || item.totalCost,
          creditAmount: "0",
          narration: isPOSUser
            ? `${item.quantity} x ${item.stockItemName || item.itemName}`
            : `${item.quantity} x ${item.stockItemName || item.itemName} @ $${item.rate}`,
          accountName: item.stockItemName || item.itemName || "Unknown Item",
          accountCode: item.stockItemCode || "-",
          isStockItem: true,
          isPurchaseItem: true,
        }));
        // SECURITY: Also redact ledger entries for POS users
        const resolveRedactedEntries = () =>
          isPOSUser
            ? entries.map((entry: Record<string, unknown>) => ({
                ...entry,
                debitAmount: "0",
                creditAmount: "0",
                narration: entry.accountName || "Account entry",
              }))
            : entries;
        const redactedEntries = resolveRedactedEntries();

        // Add supplier entry and purchase order metadata
        const result = [...redactedEntries, ...itemsWithDetails];

        // Add purchase order metadata to response (hide totals for POS users)
        const getPurchaseOrder = () => ({
          id: purchaseOrder.id,
          poNumber: purchaseOrder.poNumber,
          supplierId: purchaseOrder.supplierId,
          supplierName: supplierName,
          supplierCode: supplierCode,
          containerId: purchaseOrder.containerId,
          containerNumber: containerNumber,
          destinationCompanyId: destination?.companyId ?? null,
          destinationCompanyName: destination?.companyName ?? null,
          currency: purchaseOrder.currency,
          itemsTotal: isPOSUser ? null : purchaseOrder.itemsTotal,
          status: purchaseOrder.status,
          // Include individual charges for display
          freight: isPOSUser ? null : purchaseOrder.freight,
          fumigation: isPOSUser ? null : purchaseOrder.fumigation,
          surcharge: isPOSUser ? null : purchaseOrder.surcharge,
          documentCharges: isPOSUser ? null : purchaseOrder.documentCharges,
          otherCharges: isPOSUser ? null : purchaseOrder.otherCharges,
          discount: isPOSUser ? null : purchaseOrder.discount,
        });
        return {
          done: true as const,
          value: res.json({
            entries: result,
            purchaseOrder: getPurchaseOrder(),
          }),
        };
      }
    }
  }

  // For Production/Consumption/Mixed vouchers, get stock adjustment items
  const matchesVoucherType = () =>
    voucher.voucherType === "Production" || voucher.voucherType === "Consumption" || voucher.voucherType === "Mixed";
  if (matchesVoucherType()) {
    const adjustmentVoucher = await db.query.stockAdjustmentVouchers.findFirst({
      where: eq(stockAdjustmentVouchers.voucherId, id),
    });

    if (adjustmentVoucher) {
      const adjustmentItemsList = await loadAdjustmentItems().where(
        eq(stockAdjustmentItems.adjustmentId, adjustmentVoucher.id)
      );
      if (adjustmentItemsList.length > 0) {
        const itemsWithDetails = adjustmentItemsList.map((item) => {
          // For Mixed vouchers, determine Production vs Consumption by quantity sign
          // Positive quantity = Production (adding stock), Negative = Consumption (removing stock)
          const qty = toMoney(item.quantity).toNumber();
          const isProduction = voucher.voucherType === "Production" || (voucher.voucherType === "Mixed" && qty > 0);
          const adjustmentLabel =
            voucher.voucherType === "Mixed" ? (qty > 0 ? "Production" : "Consumption") : voucher.voucherType;
          const resolveNarration = () =>
            isPOSUser
              ? `${adjustmentLabel} of ${Math.abs(qty)} x ${item.stockItemName || "Unknown Item"}`
              : `${adjustmentLabel} of ${Math.abs(qty)} x ${item.stockItemName || "Unknown Item"} @ $${item.rate}`;
          const resolveDebitAmount = () => (isPOSUser ? "0" : isProduction ? item.totalAmount : "0");
          return {
            id: item.id,
            voucherId: id,
            stockItemId: item.stockItemId,
            stockItemName: item.stockItemName || "Unknown Item",
            stockItemCode: item.stockItemCode || "-",
            quantity: item.quantity,
            rate: isPOSUser ? null : item.rate,
            debitAmount: resolveDebitAmount(),
            creditAmount: isPOSUser ? "0" : isProduction ? "0" : item.totalAmount,
            narration: resolveNarration(),
            accountName: item.stockItemName || "Unknown Item",
            accountCode: item.stockItemCode || "-",
            isStockItem: true,
            totalAmount: isPOSUser ? null : item.totalAmount,
            adjustmentType: adjustmentLabel,
          };
        });
        return { done: true as const, value: res.json(itemsWithDetails) };
      }
    }
  }
  return { done: false as const, isPOSUser };
}

function loadAdjustmentItems() {
  return db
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
    .leftJoin(stockItems, eq(stockAdjustmentItems.stockItemId, stockItems.id));
}

async function historicalOriginalPurchaseOrder(voucherId: number, companyId: number) {
  const result = await db.execute<{ id: number }>(sql`
    SELECT DISTINCT linked.id FROM vouchers v
    CROSS JOIN LATERAL (SELECT po.id ${sql.raw(historicalLegacyPurchaseJoin)}) linked
    WHERE v.id = ${voucherId} AND v.company_id = ${companyId}
      AND v.voucher_type = 'Purchase' AND v.currency = 'USD'
      AND NOT v.optional AND v.deleted_at IS NULL
  `);
  if (result.rows.length !== 1) return undefined;
  return db.query.purchaseOrders.findFirst({
    where: and(eq(purchaseOrders.id, result.rows[0].id), eq(purchaseOrders.companyId, companyId)),
  });
}

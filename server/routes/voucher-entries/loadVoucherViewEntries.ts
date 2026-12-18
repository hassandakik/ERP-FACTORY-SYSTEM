// Extracted from ./reads.ts
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { db } from "../../db";
import { storage } from "../../storage";
import { calculateHassanPriceMetrics } from "./hassan-price";
import { stockItems, stockItemLocationPrices, locationPriceGroups, salesItems, users } from "@shared/schema";
import { and, eq, inArray, sql } from "drizzle-orm";
export type VoucherViewScope = { id: number; companyId?: number; role?: string; userId?: string };
export type VoucherViewResponder = {
  json: (body: unknown) => unknown;
  status: (status: number) => VoucherViewResponder;
};

export async function loadVoucherViewEntries(scope: VoucherViewScope, res: VoucherViewResponder) {
  const { id, companyId, role: userRole, userId } = scope;
  if (isNaN(id)) {
    return { done: true as const, value: res.status(400).json({ message: "Invalid voucher ID" }) };
  }

  // Verify voucher exists and belongs to current company
  const voucher = await storage.getVoucherById(id);
  if (!voucher) {
    return { done: true as const, value: res.status(404).json({ message: "Voucher not found" }) };
  }

  if (voucher.companyId !== companyId) {
    return {
      done: true as const,
      value: res.status(403).json({
        message: "Access denied: Voucher belongs to a different company",
      }),
    };
  }

  // Get regular voucher entries with account names
  const entries = await storage.getVoucherEntriesByVoucher(id);

  // For Sales vouchers, also get sales items
  if (voucher.voucherType === "Sales") {
    const isPOSUser = hasRolePermission(userRole, "pos.terminal");
    // Check ERP hidden field restrictions for non-POS users
    let hideSalesCostForErpUser = false;
    if (!isPOSUser) {
      const currentUserId = userId;
      if (currentUserId) {
        const [userProfile] = await db
          .select({ hiddenErpCostFields: users.hiddenErpCostFields })
          .from(users)
          .where(eq(users.id, currentUserId))
          .limit(1);
        const resolveErpHidden = () => userProfile?.hiddenErpCostFields ?? [];
        const erpHidden: string[] = resolveErpHidden();
        hideSalesCostForErpUser = erpHidden.includes("sales_profit_cost");
      }
    }
    const resolveHideCostAndProfit = () => isPOSUser || hideSalesCostForErpUser;
    const hideCostAndProfit = resolveHideCostAndProfit();
    const salesItemsList = await db
      .select({
        id: salesItems.id,
        voucherId: salesItems.voucherId,
        stockItemId: salesItems.stockItemId,
        quantity: salesItems.quantity,
        sellingPrice: salesItems.sellingPrice,
        costPrice: salesItems.costPrice,
        totalSales: salesItems.totalSales,
        profit: sql<string>`(${salesItems.totalSales}::numeric - ${salesItems.totalCost}::numeric)`,
        baseSellingPrice: stockItems.sellingPrice,
        stockItemName: stockItems.name,
        stockItemCode: stockItems.code,
      })
      .from(salesItems)
      .leftJoin(stockItems, eq(salesItems.stockItemId, stockItems.id))
      .where(eq(salesItems.voucherId, id));
    // Use the same effective price location as /api/pos/price-list.
    // A follower location inherits its master's price even when it has no
    // direct stock_item_location_prices row (e.g. MALI -> Mali Depot).
    // Never write or backfill prices while viewing a historical voucher.
    const [priceGroup] = voucher.locationId
      ? await db
          .select({ masterLocationId: locationPriceGroups.masterLocationId })
          .from(locationPriceGroups)
          .where(
            and(
              eq(locationPriceGroups.companyId, voucher.companyId),
              eq(locationPriceGroups.followerLocationId, voucher.locationId)
            )
          )
          .limit(1)
      : [];
    const resolveEffectivePriceLocationId = () => priceGroup?.masterLocationId ?? voucher.locationId;
    const effectivePriceLocationId = resolveEffectivePriceLocationId();
    const matchesEffectivePriceLocationId = () => effectivePriceLocationId && salesItemsList.length > 0;
    const locationPriceRows =
      matchesEffectivePriceLocationId()
        ? await db
            .select({
              stockItemId: stockItemLocationPrices.stockItemId,
              sellingPrice: stockItemLocationPrices.sellingPrice,
            })
            .from(stockItemLocationPrices)
            .where(
              and(
                eq(stockItemLocationPrices.locationId, effectivePriceLocationId),
                inArray(
                  stockItemLocationPrices.stockItemId,
                  salesItemsList.map((item) => item.stockItemId)
                )
              )
            )
        : [];
    const locationPriceMap = new Map(locationPriceRows.map((row) => [row.stockItemId, row.sellingPrice]));

    if (salesItemsList.length > 0) {
      const itemsWithDetails = salesItemsList.map((item) => {
        const priceListSellingPrice = locationPriceMap.get(item.stockItemId) ?? item.baseSellingPrice ?? null;
        const hassanMetrics = calculateHassanPriceMetrics(item.sellingPrice, priceListSellingPrice, item.quantity);
        const resolveConfiguredPrice = () => hideCostAndProfit || !hassanMetrics ? null : hassanMetrics.price.toFixed(2);
        return {
          id: item.id,
          voucherId: item.voucherId,
          stockItemId: item.stockItemId,
          stockItemName: item.stockItemName || "Unknown Item",
          stockItemCode: item.stockItemCode || "-",
          quantity: item.quantity,
          rate: item.sellingPrice,
          sellingPrice: item.sellingPrice,
          costPrice: hideCostAndProfit ? null : item.costPrice,
          totalSales: item.totalSales,
          profit: hideCostAndProfit ? null : item.profit,
          configuredPrice: resolveConfiguredPrice(),
          hassansPrice: hideCostAndProfit || !hassanMetrics ? null : hassanMetrics.price.toFixed(2),
          hassansProfit: hideCostAndProfit || !hassanMetrics ? null : hassanMetrics.profit.toFixed(2),
          hassansPercentage: hideCostAndProfit || !hassanMetrics ? null : hassanMetrics.percentage.toFixed(1),
          debitAmount: "0",
          creditAmount: item.totalSales,
          narration: `Sale of ${item.quantity} x ${item.stockItemName || "Unknown Item"} @ $${item.sellingPrice}`,
          accountName: item.stockItemName || "Unknown Item",
          accountCode: item.stockItemCode || "-",
          isStockItem: true,
        };
      });
      return { done: true as const, value: res.json([...entries, ...itemsWithDetails]) };
    }
  }
  return { done: false as const, id, voucher, entries };
}

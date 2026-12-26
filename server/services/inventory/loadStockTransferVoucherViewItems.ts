import { allocateTransferChargeCosts } from "@shared/stockTransferChargeAllocation";
import { stockChargeState } from "./stockTransferChargeLifecycleState";
import { sumMoney } from "../../lib/money";
import { and, eq, inArray } from "drizzle-orm";
import {
  stockItems,
  stockTransferVouchers,
  stockTransferItems,
  locations,
  ledgerAccounts,
  vouchers,
} from "@shared/schema";
import { db } from "../../db";

/** Stock-transfer lines of one voucher with their resolved source location
 * names. Returns [] when the voucher has no stock-transfer record or no lines.
 * Callers must authorize the voucher before invoking it. */
export async function loadStockTransferVoucherViewItems(voucherId: number) {
  const transferVoucher = await db.query.stockTransferVouchers.findFirst({
    where: eq(stockTransferVouchers.voucherId, voucherId),
  });
  if (!transferVoucher) return [];

  const transferItemsList = await db
    .select({
      id: stockTransferItems.id,
      transferId: stockTransferItems.transferId,
      stockItemId: stockTransferItems.stockItemId,
      sourceLocationId: stockTransferItems.sourceLocationId,
      quantity: stockTransferItems.quantity,
      valueMoved: stockTransferItems.valueMoved,
      rate: stockTransferItems.rate,
      totalAmount: stockTransferItems.totalAmount,
      stockItemName: stockItems.name,
      stockItemCode: stockItems.code,
    })
    .from(stockTransferItems)
    .leftJoin(stockItems, eq(stockTransferItems.stockItemId, stockItems.id))
    .where(eq(stockTransferItems.transferId, transferVoucher.id));
  if (transferItemsList.length === 0) return [];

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

  const state = stockChargeState(transferVoucher.chargeLifecycle);
  const charges = state?.status === "posted" ? state.charges : [];
  const plan = charges.length
    ? allocateTransferChargeCosts(
        transferItemsList.map((item) => ({
          itemId: item.stockItemId,
          sourceId: item.sourceLocationId ?? 0,
          quantity: item.quantity,
          sourceValue: item.valueMoved ?? item.totalAmount,
        })),
        sumMoney(charges.map((c) => c.amountUsd)).toFixed(2)
      )
    : null;
  const creditors = plan
    ? await db
        .select({ id: ledgerAccounts.id, name: ledgerAccounts.name })
        .from(ledgerAccounts)
        .innerJoin(vouchers, eq(vouchers.companyId, ledgerAccounts.companyId))
        .where(
          and(
            eq(vouchers.id, voucherId),
            inArray(
              ledgerAccounts.id,
              charges.map((c) => c.creditAccountId)
            )
          )
        )
    : [];
  const names = new Map(creditors.map((row) => [row.id, row.name]));
  const costs = new Map(plan?.lines.map((line) => [`${line.sourceId}:${line.itemId}`, line] as const));
  return transferItemsList.map(({ valueMoved: _source, ...item }, index) => {
    const cost = costs.get(`${item.sourceLocationId ?? 0}:${item.stockItemId}`);
    return {
      ...item,
      rate: cost?.receivedRate ?? item.rate,
      totalAmount: cost?.receivedValue ?? item.totalAmount,
      extraCost: cost?.chargeValue,
      transferCosts:
        plan && index === 0
          ? {
              base: plan.sourceValue,
              extra: plan.chargeTotal,
              perBale: plan.surchargePerBale,
              charges: charges.map(({ description, amountUsd, creditAccountId }) => ({
                description,
                amountUsd,
                creditor: names.get(creditAccountId),
              })),
            }
          : undefined,
      sourceLocationName: item.sourceLocationId
        ? (locationMap.get(item.sourceLocationId) ?? transferSourceName)
        : transferSourceName,
    };
  });
}

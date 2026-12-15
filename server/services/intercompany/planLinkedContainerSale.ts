import { defined } from "@shared/defined";
/** Verified inputs only: no route, posting authority, or database mutation.
 * Sell the entire received physical container from its ERP destination.
 * Receipt charges belong to the cost of that container, not extra revenue.
 * Historic periodic purchases were already expensed; do not debit COGS twice.
 */
export type LinkedContainerSaleFacts = {
  tradeId: number;
  receiptId: number;
  companyId: number;
  destinationCompanyId: number;
  expectedTradeVersion: number;
  currentTradeVersion: number;
  activeReceipt: boolean;
  alreadySold: boolean;
  periodOpen: boolean;
  verifiedReceiptAndStock: boolean;
  basis: "historical-periodic" | "git";
  landedCost: string;
  localChargeTotal: string;
  commission: string;
  customerLedgerId: number;
  salesAccountId: number;
  commissionAccountId: number | null;
  inventoryAccountId: number | null;
  cogsAccountId: number | null;
  items: readonly { stockItemId: number; movementId: number; quantity: string; value: string }[];
};
function amount(value: string, scale: number) {
  const m = /^(\d{1,18})(?:\.(\d+))?$/.exec(value);
  if (!m || (m[2] ?? "").length > scale) throw new Error("Invalid exact sale amount");
  return BigInt(m[1] + (m[2] ?? "").padEnd(scale, "0"));
}
const id = (x: number | null) => Number.isSafeInteger(x) && Number(x) > 0;
function money(value: bigint) {
  return (value / 100n).toString() + "." + (value % 100n).toString().padStart(2, "0");
}
function receivedStockValue(items: LinkedContainerSaleFacts["items"]) {
  const seenStock = new Set<number>(),
    seenMovements = new Set<number>();
  let value = 0n;
  for (const item of items) {
    if (
      !id(item.stockItemId) ||
      !id(item.movementId) ||
      seenStock.has(item.stockItemId) ||
      seenMovements.has(item.movementId) ||
      amount(item.quantity, 3) <= 0n
    )
      throw new Error("Invalid or duplicate received stock evidence");
    seenStock.add(item.stockItemId);
    seenMovements.add(item.movementId);
    value += amount(item.value, 2);
  }
  return value;
}
export function planLinkedContainerSale(f: LinkedContainerSaleFacts) {
  if (
    ![f.tradeId, f.receiptId, f.companyId, f.destinationCompanyId, f.expectedTradeVersion, f.currentTradeVersion].every(
      id
    ) ||
    f.companyId !== f.destinationCompanyId ||
    f.expectedTradeVersion !== f.currentTradeVersion ||
    !f.activeReceipt ||
    f.alreadySold ||
    !f.periodOpen ||
    !f.verifiedReceiptAndStock
  )
    throw new Error("Sale requires current, unsold, received destination stock and an open posting period");
  if (f.basis !== "historical-periodic" && f.basis !== "git") throw new Error("Unknown receipt accounting basis");
  const landed = amount(f.landedCost, 2),
    local = amount(f.localChargeTotal, 2),
    commission = amount(f.commission, 2),
    cost = landed + local;
  if (landed <= 0n || cost <= 0n || !f.items.length) throw new Error("Verified receipt cost required");
  const value = receivedStockValue(f.items);
  if (value !== cost) throw new Error("Received stock value does not reconcile to the full landed cost");
  const accountIds = [
    f.customerLedgerId,
    f.salesAccountId,
    ...(commission > 0n ? [f.commissionAccountId] : []),
    ...(f.basis === "git" ? [f.inventoryAccountId, f.cogsAccountId] : []),
  ];
  if (accountIds.some((x) => !id(x)) || new Set(accountIds).size !== accountIds.length)
    throw new Error("Distinct verified destination posting accounts required");
  const total = cost + commission;
  const sales = [
    { ledgerAccountId: f.customerLedgerId, debit: money(total), credit: "0.00" },
    { ledgerAccountId: f.salesAccountId, debit: "0.00", credit: money(cost) },
    ...(commission > 0n
      ? [
          {
            ledgerAccountId: defined(f.commissionAccountId, "commission account"),
            debit: "0.00",
            credit: money(commission),
          },
        ]
      : []),
  ];
  const cogs =
    f.basis === "git"
      ? [
          { ledgerAccountId: defined(f.cogsAccountId, "COGS account"), debit: money(cost), credit: "0.00" },
          { ledgerAccountId: defined(f.inventoryAccountId, "inventory account"), debit: "0.00", credit: money(cost) },
        ]
      : [];
  return {
    tradeId: f.tradeId,
    receiptId: f.receiptId,
    destinationCompanyId: f.companyId,
    containerCost: money(cost),
    commission: money(commission),
    totalAmount: money(total),
    sales,
    cogs,
    stockIssues: f.items.map((item) => ({ ...item })),
    postingAuthorized: false as const,
  };
}

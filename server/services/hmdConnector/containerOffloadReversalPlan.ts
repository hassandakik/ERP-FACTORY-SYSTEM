import { utcToday } from "../../lib/dateUtils";
import Decimal from "decimal.js";
import { and, eq, inArray, isNull, like, or } from "drizzle-orm";

import { toMoney } from "../../lib/money";
import { assertNoLinkedSupplierReturnsTx } from "../containers/offload-lifecycle/assertNoLinkedSupplierReturnsTx";
import { assertPropertiesLocalReceivingTx } from "../containers/offload-lifecycle/assertPropertiesLocalReceivingTx";
import {
  asTransaction,
  balance,
  revision,
  type OffloadReverseRequest,
  type StockEffect,
} from "./containerOffloadBindingSupport";
import {
  containerOffloadItems,
  containerOffloads,
  containers,
  inventory,
  voucherEntries,
  vouchers,
} from "@shared/schema";
export async function planReverseDetailed(
  context: unknown,
  companyId: number,
  request: OffloadReverseRequest,
  lock = false
) {
  if (request.businessDate !== utcToday()) {
    return { status: "blocked" as const, code: "invalid_period" as const };
  }
  const tx = asTransaction(context);
  const header = await reverseContainer(tx, companyId, request, lock);
  if (header.status === "blocked") return header;
  const { container } = header;
  const receipt = await reverseOffload(tx, companyId, request, lock);
  if (receipt.status === "blocked") return receipt;
  const { offload } = receipt;
  const lines = await reverseItems(tx, offload, lock);
  if (lines.status === "blocked") return lines;
  const { items } = lines;
  const impact = await reversalStockImpact(tx, companyId, offload, items, lock);
  if (impact.status === "blocked") return impact;
  const { stock, originalStock } = impact;
  const posting = await originalJournal(tx, companyId, request);
  if (posting.status === "blocked") return posting;
  const { journal, entries } = posting;
  const charges = await originalCharges(tx, companyId, container, offload);
  if (charges.status === "blocked") return charges;
  const { chargeVouchers, chargeEntries } = charges;
  const retirements = [
    { voucherId: journal.id, revision: revision({ journal, entries }) },
    ...chargeVouchers.map((voucher) => ({
      voucherId: voucher.id,
      revision: revision({
        voucher,
        entries: chargeEntries.filter((entry) => entry.voucherId === voucher.id),
      }),
    })),
  ].sort((left, right) => left.voucherId - right.voucherId);
  const sourceRevision = revision({ companyId, request, stock, originalStock, retirements });
  return {
    status: "ready" as const,
    effect: {
      companyId,
      revision: revision({ sourceRevision, kind: "container-offload-reverse" }),
      sourceRevision,
      stock,
      originalStock,
      journals: [],
      retirements,
      originalRetirements: retirements,
    },
  };
}
export async function inventoryBalance(
  tx: ReturnType<typeof asTransaction>,
  companyId: number,
  locationId: number,
  stockItemId: number,
  lock: boolean
) {
  let inventoryQuery = tx
    .select({ quantity: inventory.quantity, totalValue: inventory.totalValue })
    .from(inventory)
    .where(
      and(
        eq(inventory.companyId, companyId),
        eq(inventory.locationId, locationId),
        eq(inventory.stockItemId, stockItemId)
      )
    )
    .limit(1);
  if (lock) inventoryQuery = inventoryQuery.for("update") as typeof inventoryQuery;
  const before = balance((await inventoryQuery)[0]);
  return before;
}
async function reverseContainer(
  tx: ReturnType<typeof asTransaction>,
  companyId: number,
  request: OffloadReverseRequest,
  lock: boolean
) {
  let containerQuery = tx
    .select()
    .from(containers)
    .where(and(eq(containers.id, request.containerId), eq(containers.companyId, companyId)))
    .limit(1);
  if (lock) containerQuery = containerQuery.for("update") as typeof containerQuery;
  const [container] = await containerQuery;
  if (!container || container.status !== "OFFLOADED" || container.offloadDate !== request.businessDate) {
    return { status: "blocked" as const, code: "invalid_state" as const };
  }
  return { status: "ready" as const, container };
}
async function reverseOffload(
  tx: ReturnType<typeof asTransaction>,
  companyId: number,
  request: OffloadReverseRequest,
  lock: boolean
) {
  let offloadQuery = tx
    .select()
    .from(containerOffloads)
    .where(and(eq(containerOffloads.id, request.offloadId), eq(containerOffloads.containerId, request.containerId)))
    .limit(1);
  if (lock) offloadQuery = offloadQuery.for("update") as typeof offloadQuery;
  const [offload] = await offloadQuery;
  if (!offload || offload.optional) {
    return { status: "blocked" as const, code: "unsupported_workflow" as const };
  }
  const policy = await assertPropertiesLocalReceivingTx(tx, companyId, request.containerId);
  if (policy.enrolled) return { status: "blocked" as const, code: "unsupported_workflow" as const };
  await assertNoLinkedSupplierReturnsTx(tx, companyId, offload.id);
  return { status: "ready" as const, offload };
}
async function reverseItems(
  tx: ReturnType<typeof asTransaction>,
  offload: typeof containerOffloads.$inferSelect,
  lock: boolean
) {
  let itemQuery = tx.select().from(containerOffloadItems).where(eq(containerOffloadItems.offloadId, offload.id));
  if (lock) itemQuery = itemQuery.for("update") as typeof itemQuery;
  const items = (await itemQuery).sort((left, right) => left.stockItemId - right.stockItemId);
  if (!items.length || new Set(items.map((item) => item.stockItemId)).size !== items.length) {
    return { status: "blocked" as const, code: "unverified_valuation" as const };
  }
  return { status: "ready" as const, items };
}
async function reversalStockImpact(
  tx: ReturnType<typeof asTransaction>,
  companyId: number,
  offload: typeof containerOffloads.$inferSelect,
  items: (typeof containerOffloadItems.$inferSelect)[],
  lock: boolean
) {
  const stock: StockEffect[] = [];
  const originalStock: Array<{ stockItemId: number; locationId: number; quantityDelta: string; valueDelta: string }> =
    [];
  for (const item of items) {
    if (item.valueMoved === null) return { status: "blocked" as const, code: "unverified_valuation" as const };
    const current = await inventoryBalance(tx, companyId, offload.locationId, item.stockItemId, lock);
    const itemQuantity = new Decimal(item.quantity);
    const itemValue = toMoney(item.valueMoved);
    if (
      !itemQuantity.isPositive() ||
      itemValue.isNegative() ||
      current.quantity.lessThan(itemQuantity) ||
      current.value.lessThan(itemValue)
    ) {
      return { status: "blocked" as const, code: "dependent_movements" as const };
    }
    stock.push({
      stockItemId: item.stockItemId,
      locationId: offload.locationId,
      beforeQuantity: current.quantity.toFixed(3),
      afterQuantity: current.quantity.minus(itemQuantity).toFixed(3),
      beforeValue: current.value.toFixed(2),
      afterValue: current.value.minus(itemValue).toFixed(2),
    });
    originalStock.push({
      stockItemId: item.stockItemId,
      locationId: offload.locationId,
      quantityDelta: itemQuantity.toFixed(3),
      valueDelta: itemValue.toFixed(2),
    });
  }
  return { status: "ready" as const, stock, originalStock };
}
async function originalJournal(
  tx: ReturnType<typeof asTransaction>,
  companyId: number,
  request: OffloadReverseRequest
) {
  const voucherNumber = `STOCK-IN-${request.containerId}-${request.offloadId}`;
  const [journal] = await tx
    .select({ id: vouchers.id, voucherNumber: vouchers.voucherNumber, voucherDate: vouchers.voucherDate })
    .from(vouchers)
    .where(
      and(eq(vouchers.companyId, companyId), eq(vouchers.voucherNumber, voucherNumber), isNull(vouchers.deletedAt))
    )
    .limit(1);
  if (!journal) return { status: "blocked" as const, code: "unverified_valuation" as const };
  const entries = await tx
    .select({
      accountId: voucherEntries.ledgerAccountId,
      debit: voucherEntries.debitAmount,
      credit: voucherEntries.creditAmount,
    })
    .from(voucherEntries)
    .where(eq(voucherEntries.voucherId, journal.id));
  const debit = entries.reduce((sum, entry) => sum.plus(toMoney(entry.debit)), toMoney(0));
  const credit = entries.reduce((sum, entry) => sum.plus(toMoney(entry.credit)), toMoney(0));
  if (entries.length < 2 || !debit.isPositive() || !debit.equals(credit)) {
    return { status: "blocked" as const, code: "unverified_valuation" as const };
  }
  return { status: "ready" as const, journal, entries };
}
async function originalCharges(
  tx: ReturnType<typeof asTransaction>,
  companyId: number,
  container: typeof containers.$inferSelect,
  offload: typeof containerOffloads.$inferSelect
) {
  const chargeVoucherNumbers = [
    `DUTY-${container.containerNumber}-${container.id}`,
    `OFFICE-${container.containerNumber}-${container.id}`,
    `TRANS-${container.containerNumber}-${container.id}`,
    `XFER-${container.containerNumber}-${container.id}`,
  ];
  const chargeVouchers = await tx
    .select({ id: vouchers.id, voucherNumber: vouchers.voucherNumber, voucherDate: vouchers.voucherDate })
    .from(vouchers)
    .where(
      and(
        eq(vouchers.companyId, companyId),
        isNull(vouchers.deletedAt),
        or(
          inArray(vouchers.voucherNumber, chargeVoucherNumbers),
          like(vouchers.voucherNumber, `CHG-${container.containerNumber}-${container.id}-%`)
        )
      )
    );
  const chargeEntries = chargeVouchers.length
    ? await tx
        .select({
          voucherId: voucherEntries.voucherId,
          accountId: voucherEntries.ledgerAccountId,
          debit: voucherEntries.debitAmount,
          credit: voucherEntries.creditAmount,
        })
        .from(voucherEntries)
        .where(
          inArray(
            voucherEntries.voucherId,
            chargeVouchers.map((voucher) => voucher.id)
          )
        )
    : [];
  const chargeDebit = chargeEntries.reduce((sum, entry) => sum.plus(toMoney(entry.debit)), toMoney(0));
  const chargeCredit = chargeEntries.reduce((sum, entry) => sum.plus(toMoney(entry.credit)), toMoney(0));
  if (
    (!toMoney(offload.totalCharges).isZero() && chargeVouchers.length === 0) ||
    !chargeDebit.equals(chargeCredit) ||
    !chargeDebit.equals(toMoney(offload.totalCharges)) ||
    chargeVouchers.some((voucher) => chargeEntries.filter((entry) => entry.voucherId === voucher.id).length < 2)
  ) {
    return { status: "blocked" as const, code: "unverified_valuation" as const };
  }
  return { status: "ready" as const, chargeVouchers, chargeEntries };
}

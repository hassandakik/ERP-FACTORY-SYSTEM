import { stable } from "./effectRevision";
import Decimal from "decimal.js";
import { and, eq, inArray } from "drizzle-orm";

import {
  intercompanyAuditEvents,
  intercompanyDestinationReceiptItems,
  intercompanyDestinationReceipts,
  intercompanyReceiptLocalChargeVouchers,
  intercompanyTrades,
  inventory,
  vouchers,
  voucherEntries,
} from "@shared/schema";
import type { DbTransaction } from "../../db";
import { applyLinkedTradeReceiptTx } from "../intercompany/receipt";
import type { LinkedReceiptApprovalPlan, ReadyLinkedReceiptPlan } from "hmd-system-connector/inventory";
type Receipt = Awaited<ReturnType<typeof verifiedReceipt>>;
async function verifiedReceipt(
  database: DbTransaction,
  fresh: ReadyLinkedReceiptPlan,
  plan: LinkedReceiptApprovalPlan,
  result: Awaited<ReturnType<typeof applyLinkedTradeReceiptTx>>
) {
  const [receipt] = await database
    .select()
    .from(intercompanyDestinationReceipts)
    .where(
      and(
        eq(intercompanyDestinationReceipts.id, result.receiptId),
        eq(intercompanyDestinationReceipts.tradeId, fresh.tradeId),
        eq(intercompanyDestinationReceipts.destinationCompanyId, fresh.destinationCompanyId)
      )
    )
    .limit(1);
  if (
    !receipt ||
    receipt.locationId !== fresh.locationId ||
    receipt.inventoryAccountId !== fresh.inventoryAccountId ||
    receipt.gitAccountId !== fresh.journal[1].accountId ||
    receipt.receiptVoucherId == null ||
    receipt.requestKey !== plan.request.requestKey ||
    receipt.accountingBasis !== "git" ||
    new Decimal(receipt.landedCost).toFixed(2) !== fresh.landedCost ||
    new Decimal(receipt.localChargeTotal).toFixed(2) !== fresh.localChargeTotal
  )
    throw new Error("HMD linked receipt readback failed");
  return { ...receipt, receiptVoucherId: receipt.receiptVoucherId };
}
async function verifyAllocation(database: DbTransaction, fresh: ReadyLinkedReceiptPlan, receipt: Receipt) {
  const items = await database
    .select()
    .from(intercompanyDestinationReceiptItems)
    .where(eq(intercompanyDestinationReceiptItems.receiptId, receipt.id));
  const expected = [...fresh.rows].sort((a, b) => a.stockItemId - b.stockItemId),
    actual = items
      .map((row) => ({
        stockItemId: row.stockItemId,
        quantity: new Decimal(row.quantity).toFixed(3),
        landedValue: new Decimal(row.landedValue).toFixed(2),
        moved: new Decimal(row.valueMoved).toFixed(2),
      }))
      .sort((a, b) => a.stockItemId - b.stockItemId);
  if (
    actual.length !== expected.length ||
    actual.some(
      (row, index) =>
        row.stockItemId !== expected[index].stockItemId ||
        row.quantity !== expected[index].quantity ||
        row.landedValue !== expected[index].landedValue ||
        row.moved !== expected[index].landedValue
    )
  )
    throw new Error("HMD linked receipt allocation readback failed");
  return expected;
}
async function verifyBalances(
  database: DbTransaction,
  fresh: ReadyLinkedReceiptPlan,
  expected: ReadyLinkedReceiptPlan["rows"]
) {
  const balances = await database
    .select()
    .from(inventory)
    .where(
      and(
        eq(inventory.companyId, fresh.destinationCompanyId),
        eq(inventory.locationId, fresh.locationId),
        inArray(
          inventory.stockItemId,
          expected.map((row) => row.stockItemId)
        )
      )
    );
  if (
    balances.length !== expected.length ||
    expected.some((row) => {
      const balance = balances.find((item) => item.stockItemId === row.stockItemId);
      return (
        !balance ||
        new Decimal(balance.quantity).lt(row.quantity) ||
        new Decimal(balance.totalValue).lt(row.landedValue)
      );
    })
  )
    throw new Error("HMD linked receipt inventory readback failed");
}
async function verifyJournal(database: DbTransaction, fresh: ReadyLinkedReceiptPlan, receipt: Receipt) {
  const entries = await database
    .select()
    .from(voucherEntries)
    .where(eq(voucherEntries.voucherId, receipt.receiptVoucherId));
  const debit = entries
    .filter((row) => row.ledgerAccountId === fresh.inventoryAccountId)
    .reduce((sum, row) => sum.plus(row.debitAmount ?? "0"), new Decimal(0));
  const credit = entries
    .filter((row) => row.ledgerAccountId === receipt.gitAccountId)
    .reduce((sum, row) => sum.plus(row.creditAmount ?? "0"), new Decimal(0));
  if (entries.length !== 2 || !debit.eq(fresh.landedCost) || !credit.eq(fresh.landedCost) || !debit.eq(credit))
    throw new Error("HMD linked receipt GIT settlement readback failed");
}
async function readChargeRows(database: DbTransaction, fresh: ReadyLinkedReceiptPlan) {
  const chargeRows = await database
    .select({
      position: intercompanyReceiptLocalChargeVouchers.position,
      kind: intercompanyReceiptLocalChargeVouchers.kind,
      amount: intercompanyReceiptLocalChargeVouchers.amount,
      voucherId: intercompanyReceiptLocalChargeVouchers.voucherId,
      companyId: vouchers.companyId,
      voucherType: vouchers.voucherType,
      ledgerAccountId: voucherEntries.ledgerAccountId,
      debitAmount: voucherEntries.debitAmount,
      creditAmount: voucherEntries.creditAmount,
    })
    .from(intercompanyReceiptLocalChargeVouchers)
    .innerJoin(vouchers, eq(vouchers.id, intercompanyReceiptLocalChargeVouchers.voucherId))
    .innerJoin(voucherEntries, eq(voucherEntries.voucherId, vouchers.id))
    .where(eq(intercompanyReceiptLocalChargeVouchers.tradeId, fresh.tradeId));
  return chargeRows;
}
function verifyChargeEntries(fresh: ReadyLinkedReceiptPlan, chargeRows: Awaited<ReturnType<typeof readChargeRows>>) {
  for (const effect of fresh.chargeJournals) {
    const rows = chargeRows.filter(
      (row) => row.position === effect.position && row.kind === effect.kind && new Decimal(row.amount).eq(effect.amount)
    );
    const debitRow = rows.find(
      (row) =>
        row.ledgerAccountId === effect.debitAccountId &&
        new Decimal(row.debitAmount ?? "0").eq(effect.amount) &&
        new Decimal(row.creditAmount ?? "0").isZero()
    );
    const creditRow = rows.find(
      (row) =>
        row.ledgerAccountId === effect.creditAccountId &&
        new Decimal(row.creditAmount ?? "0").eq(effect.amount) &&
        new Decimal(row.debitAmount ?? "0").isZero()
    );
    if (
      rows.length !== 2 ||
      !debitRow ||
      !creditRow ||
      rows.some(
        (row) =>
          row.companyId !== fresh.destinationCompanyId ||
          row.voucherType !== "Payment" ||
          row.voucherId !== rows[0].voucherId
      )
    )
      throw new Error("HMD linked local charge journal readback failed");
  }
}
function verifyAuditValues(
  fresh: ReadyLinkedReceiptPlan,
  auditPayload: NonNullable<Awaited<ReturnType<typeof receiptAudit>>>
) {
  if (JSON.stringify(stable(auditPayload.localCharges)) !== JSON.stringify(stable(fresh.localCharges)))
    throw new Error("HMD linked receipt local charge audit mismatch");
  if (auditPayload.localChargeTotal !== fresh.localChargeTotal || auditPayload.inventoryValue !== fresh.inventoryValue)
    throw new Error("HMD linked receipt value audit mismatch");
  if (
    !Array.isArray(auditPayload.localChargeVoucherIds) ||
    auditPayload.localChargeVoucherIds.length !== fresh.chargeJournals.length
  )
    throw new Error("HMD linked receipt voucher audit mismatch");
  if (auditPayload.noPropertiesStockCreated !== true || auditPayload.noAdditionalSupplierLiabilityCreated !== true)
    throw new Error("HMD linked receipt isolation audit mismatch");
}
async function receiptAudit(database: DbTransaction, fresh: ReadyLinkedReceiptPlan, receipt: Receipt) {
  const [audit] = await database
    .select({ id: intercompanyAuditEvents.id, payload: intercompanyAuditEvents.payload })
    .from(intercompanyAuditEvents)
    .where(
      and(
        eq(intercompanyAuditEvents.eventKey, `ic-destination-stock-received:${receipt.id}`),
        eq(intercompanyAuditEvents.sourceCompanyId, fresh.sourceCompanyId)
      )
    )
    .limit(1);
  const auditPayload = audit?.payload as
    | {
        localCharges?: unknown;
        localChargeTotal?: unknown;
        inventoryValue?: unknown;
        localChargeVoucherIds?: unknown;
        noPropertiesStockCreated?: unknown;
        noAdditionalSupplierLiabilityCreated?: unknown;
      }
    | undefined;
  return auditPayload;
}
async function verifyProvenance(database: DbTransaction, fresh: ReadyLinkedReceiptPlan, receipt: Receipt) {
  const [trade] = await database.select().from(intercompanyTrades).where(eq(intercompanyTrades.id, fresh.tradeId));
  const auditPayload = await receiptAudit(database, fresh, receipt);
  if (
    !trade ||
    trade.originalSupplierPoId == null ||
    !fresh.sourceOrderIds.includes(trade.originalSupplierPoId) ||
    trade.destinationPoId !== fresh.destinationOrderId ||
    !auditPayload
  )
    throw new Error("HMD linked receipt provenance readback failed");
  verifyAuditValues(fresh, auditPayload);
}
export async function verifyLinkedReceipt(
  database: DbTransaction,
  fresh: ReadyLinkedReceiptPlan,
  plan: LinkedReceiptApprovalPlan,
  result: Awaited<ReturnType<typeof applyLinkedTradeReceiptTx>>
) {
  const receipt = await verifiedReceipt(database, fresh, plan, result);
  const expected = await verifyAllocation(database, fresh, receipt);
  await verifyBalances(database, fresh, expected);
  await verifyJournal(database, fresh, receipt);
  const chargeRows = await readChargeRows(database, fresh);
  if (chargeRows.length !== fresh.chargeJournals.length * 2)
    throw new Error("HMD linked local charge voucher count mismatch");
  verifyChargeEntries(fresh, chargeRows);
  await verifyProvenance(database, fresh, receipt);
  return receipt;
}

import { and, eq, inArray, isNull } from "drizzle-orm";
import { auditLog, inventory, inventoryValueMovements, ledgerAccounts, stockTransferVouchers } from "@shared/schema";
import { isSupportedAccountingCurrency, normalizeAccountingCurrencyAlias } from "@shared/currencyCatalog";
import { allocateTransferChargeCosts } from "@shared/stockTransferChargeAllocation";
import type { DbTransaction } from "../../db";
import { HttpError } from "../../lib/httpError";
import { MoneyDecimal, toMoney } from "../../lib/money";
import { lockInventoryRow } from "../../storage/inventoryRowLock";
import { classifyAccountType } from "../accounting/account/accountClassification";
import { postErpVoucherTx, type ErpVoucherLine } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { readChargeSnapshot } from "./stockTransferChargeLifecycleState";
import { getOrCreateInventoryControlAccount } from "../accounting/inventoryControlAccount";

export interface StockTransferChargeInput {
  description: string;
  debitAccountId: number;
  creditAccountId: number;
  amount: string;
  currency: string;
  fxRateToUsd: string;
}

function invalidCharge(message: string) {
  return new HttpError(400, message, "STOCK_TRANSFER_CHARGE_INVALID");
}

const decimalText = /^\d{1,15}(?:\.\d{1,10})?$/;

export function normalizeStockTransferCharges(charges: readonly StockTransferChargeInput[]) {
  return charges.map((charge) => {
    const description = charge.description.trim();
    const currency = normalizeAccountingCurrencyAlias(charge.currency);
    if (
      !description ||
      description.length > 250 ||
      !(isSupportedAccountingCurrency(currency) || currency === "LBP") ||
      !Number.isSafeInteger(charge.debitAccountId) ||
      charge.debitAccountId <= 0 ||
      !Number.isSafeInteger(charge.creditAccountId) ||
      charge.creditAccountId <= 0 ||
      charge.debitAccountId === charge.creditAccountId ||
      !decimalText.test(charge.amount) ||
      (currency !== "USD" && !decimalText.test(charge.fxRateToUsd))
    ) {
      throw invalidCharge(
        "Enter a description, Inventory, a different liability account, and a valid amount and historical FX rate."
      );
    }
    const amount = toMoney(charge.amount);
    const rate = currency === "USD" ? new MoneyDecimal(1) : toMoney(charge.fxRateToUsd);
    const amountUsd = amount.times(rate).toDecimalPlaces(2);
    if (!amount.gt(0) || !rate.gt(0) || !amountUsd.gt(0) || amountUsd.gte("1000000000000")) {
      throw invalidCharge("Each charge must have a positive, supported USD equivalent.");
    }
    return {
      ...charge,
      description,
      currency,
      amount: amount.toFixed(),
      fxRateToUsd: rate.toFixed(),
      amountUsd: amountUsd.toFixed(2),
    };
  });
}

export type NormalizedStockTransferCharges = ReturnType<typeof normalizeStockTransferCharges>;

export async function chargeJournalLines(
  tx: DbTransaction,
  companyId: number,
  charges: NormalizedStockTransferCharges
) {
  const control = await getOrCreateInventoryControlAccount(tx, companyId);
  const ids = [...new Set(charges.map((charge) => charge.creditAccountId))].sort((a, b) => a - b);
  const creditors = await tx
    .select()
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.companyId, companyId),
        eq(ledgerAccounts.active, true),
        isNull(ledgerAccounts.deletedAt),
        inArray(ledgerAccounts.id, ids)
      )
    )
    .orderBy(ledgerAccounts.id)
    .for("share");
  if (
    charges.some((charge) => charge.debitAccountId !== control.id) ||
    creditors.length !== ids.length ||
    creditors.some((row) => classifyAccountType(row.accountType, row.subType) !== "liability")
  ) {
    throw invalidCharge(
      "The debit must be the company Inventory control account and each credit must be an active liability in that company."
    );
  }
  const total = charges.reduce((sum, charge) => sum.plus(charge.amountUsd), new MoneyDecimal(0));
  const lines: ErpVoucherLine[] = [
    { ledgerAccountId: control.id, debit: total, narration: "Capitalized stock transfer charges" },
    ...charges.map((charge) => ({
      ledgerAccountId: charge.creditAccountId,
      credit: charge.amountUsd,
      narration: charge.description,
    })),
  ];
  return { total, lines };
}

interface ChargePosting {
  companyId: number;
  transferId: number;
  transferVoucherNumber: string;
  date: string;
  locationId: number;
  actorUserId: string;
  charges: NormalizedStockTransferCharges;
  fingerprint: string;
  items: Array<{ stockItemId: number; sourceLocationId: number; quantity: string; valueMoved: string }>;
}

export async function postStockTransferChargesTx(tx: DbTransaction, input: ChargePosting) {
  const { companyId, transferId, locationId, charges } = input;
  const { total, lines } = await chargeJournalLines(tx, companyId, charges);
  const allocation = allocateTransferChargeCosts(
    input.items.map((item) => ({
      itemId: item.stockItemId,
      sourceId: item.sourceLocationId,
      sourceValue: item.valueMoved,
      quantity: item.quantity,
    })),
    total.toFixed(2)
  );
  if (!allocation) throw invalidCharge("Unable to allocate the charges to the transfer's exact source values.");

  const { voucher, replayed } = await postErpVoucherTx(tx, {
    companyId,
    voucherType: "Journal",
    voucherDate: input.date,
    locationId,
    currency: "USD",
    exchangeRate: "1",
    description: `Stock Transfer Order charges - ${input.transferVoucherNumber}`,
    sourceModule: "STOCK_TRANSFER_ORDER_CHARGES",
    source: { type: "stock-transfer-order-charges", id: transferId },
    actor: { userId: input.actorUserId, username: input.actorUserId },
    lines,
  });
  if (replayed) throw new HttpError(409, "A charge journal already exists for this transfer.");
  const byItem = new Map<number, ReturnType<typeof toMoney>>();
  for (const row of allocation.lines) {
    byItem.set(row.itemId, (byItem.get(row.itemId) ?? new MoneyDecimal(0)).plus(row.chargeValue));
  }
  for (const [stockItemId, amount] of byItem) {
    if (amount.isZero()) continue;
    const row = await lockInventoryRow(tx, locationId, stockItemId);
    if (!row || !toMoney(row.quantity).gt(0))
      throw new HttpError(409, "Charged stock must be on hand at the destination.");
    const newValue = toMoney(row.total_value).plus(amount);
    await tx
      .update(inventory)
      .set({
        totalValue: newValue.toFixed(2),
        averageRate: newValue.div(row.quantity).toFixed(7),
        lastUpdated: new Date(),
      })
      .where(and(eq(inventory.id, row.id), eq(inventory.companyId, companyId)));
    await tx.insert(inventoryValueMovements).values({
      companyId,
      stockItemId,
      locationId,
      movementDate: input.date,
      sourceId: String(transferId),
      sourceNumber: voucher.voucherNumber,
      sourceType: "stock-transfer-order-charges",
      quantityDelta: "0",
      valueDelta: amount.toFixed(2),
    });
  }

  const chargePosting = { charges, allocation, fingerprint: input.fingerprint };
  const snapshot = await readChargeSnapshot(
    tx,
    companyId,
    locationId,
    input.items.map((item) => item.stockItemId)
  );
  const [transfer] = await tx
    .update(stockTransferVouchers)
    .set({
      chargeVoucherId: voucher.id,
      chargePosting: { fingerprint: input.fingerprint },
      chargeLifecycle: { status: "posted", revision: 1, charges, snapshot, lastJournalId: voucher.id },
    })
    .where(eq(stockTransferVouchers.id, transferId))
    .returning();
  await tx.insert(auditLog).values({
    companyId,
    userId: input.actorUserId,
    username: input.actorUserId,
    action: "post",
    tableName: "stock_transfer_order_charges",
    recordId: transferId,
    recordIdentifier: input.transferVoucherNumber,
    changes: { chargeVoucherId: { new: voucher.id }, chargePosting: { new: chargePosting } },
  });
  return transfer;
}

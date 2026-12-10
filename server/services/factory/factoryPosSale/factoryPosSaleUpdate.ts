// Factory POS sale edit: check the edited sale like a new one, then replace
// its lines, bales, daybook rows, customer balance and ledger vouchers in one
// transaction. Every refusal is thrown as a FactoryPosSaleRefusalError.
import type { Request } from "express";
import { db } from "../../../db";
import { customerBalances, factoryDaybookEntries, factoryPosSales, factoryPosSaleItems } from "@shared/schema";
import { eq, and, sql } from "drizzle-orm";
import { takeFactoryBalesTx } from "../factoryStockState";
import { toMoney } from "../../../lib/money";
import { postFactoryPosCogsTx } from "../../accounting/perpetualInventory/factoryPosCogs";
import { posSaleBalesCostTx, recordPosSaleBalesTx, releasePosSaleBalesTx } from "../factoryPosSaleBales";
import { FactoryPosSaleRefusalError, postFactoryPosReceiptTx } from "../../accounting/factoryPosReceipt";
import { removeFactoryPosCustomerBalancesTx } from "./factoryPosSaleFinancials";
import {
  factoryPosSaleRateOrThrow,
  postingInput,
  refusedSaleBodyId,
  saleAmounts,
  usdAtRate,
} from "./factoryPosSaleAmounts";
import { refuseSale, type FactoryPosSaleBody } from "./factoryPosSaleCreate";

export interface FactoryPosSaleEditRequest {
  /** The session's factory company (or current company). */
  companyId: number | undefined;
  saleId: number;
  body: FactoryPosSaleBody;
  /** Whose locations the sale may name. */
  session: Request["session"];
}

/** The sale being edited and the edit's fields; refuses a missing, voided or REF SAC sale. */
export async function loadEditableFactoryPosSale({ companyId, saleId, body }: FactoryPosSaleEditRequest) {
  if (!companyId) refuseSale("No company selected");
  const [existingSale] = await db
    .select()
    .from(factoryPosSales)
    .where(and(eq(factoryPosSales.id, saleId), eq(factoryPosSales.companyId, companyId)));
  if (!existingSale) throw new FactoryPosSaleRefusalError(404, "Sale not found");
  if (
    existingSale.hasRefSacs ||
    (Array.isArray(body?.items) &&
      body.items.some((item: { refSacReference?: unknown }) => item.refSacReference !== undefined))
  ) {
    throw new FactoryPosSaleRefusalError(409, "REF SAC sales cannot be edited. Reverse the sale and create a new one.");
  }
  if (existingSale.status === "VOIDED") refuseSale("Cannot edit a voided sale");
  const { locationId, customerName, customerId, notes, txDate, currencyCode, cashAccountId } = body;
  const { paymentType, depositAmount, items, expenses } = body;
  if (!items || !Array.isArray(items) || items.length === 0) refuseSale("At least one item is required");
  return {
    companyId,
    saleId,
    existingSale,
    locationId,
    customerName,
    customerId,
    notes,
    txDate,
    currencyCode,
    cashAccountId,
    paymentType,
    depositAmount,
    items,
    expenses,
  };
}

type FactoryPosSaleEdit = Awaited<ReturnType<typeof planFactoryPosSaleEdit>>;
type DbTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Every check of an edit, before any write: the sale, its new amounts and the rate. */
export async function planFactoryPosSaleEdit(request: FactoryPosSaleEditRequest) {
  const {
    companyId,
    saleId,
    existingSale,
    locationId,
    customerName,
    customerId,
    notes,
    txDate,
    currencyCode,
    cashAccountId,
    paymentType,
    depositAmount,
    items,
    expenses,
  } = await loadEditableFactoryPosSale(request);

  const parsedCustomerId = customerId ? parseInt(customerId) : null;
  const amounts = saleAmounts({ paymentType, depositAmount, items, expenses });
  if (!amounts) refuseSale("Invalid amount");
  const { isCredit, depositAmt, lines, totalAmount, expenseRows, posting } = amounts;
  const refused = await refusedSaleBodyId(request.session, companyId, locationId, cashAccountId, expenseRows);
  if (refused) refuseSale(refused);
  const saleDate = String(txDate || existingSale.txDate);
  const rate = await factoryPosSaleRateOrThrow(companyId, {
    customerId: parsedCustomerId,
    cashAccountId,
    currencyCode,
    saleDate,
    posting,
  });

  return {
    companyId,
    saleId,
    existingSale,
    locationId,
    customerName,
    notes,
    txDate,
    currencyCode,
    cashAccountId,
    items,
    parsedCustomerId,
    isCredit,
    depositAmt,
    lines,
    totalAmount,
    expenseRows,
    posting,
    rate,
  };
}

/** Edits a factory POS sale; returns the updated sale row. */
export async function updateFactoryPosSale(request: FactoryPosSaleEditRequest) {
  const edit = await planFactoryPosSaleEdit(request);
  const {
    companyId,
    saleId,
    existingSale,
    locationId,
    customerName,
    notes,
    txDate,
    currencyCode,
    cashAccountId,
    parsedCustomerId,
    isCredit,
    depositAmt,
    totalAmount,
    expenseRows,
    posting,
    rate,
  } = edit;
  return db.transaction(async (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => {
    await restoreSoldBalesTx(tx, edit);

    // Step 2: Delete old items
    await tx.delete(factoryPosSaleItems).where(eq(factoryPosSaleItems.saleId, saleId));

    // Step 3: Update sale record
    const [updatedSale] = await tx
      .update(factoryPosSales)
      .set({
        txDate: txDate || existingSale.txDate,
        locationId: locationId || null,
        customerName: customerName || null,
        customerId: parsedCustomerId,
        notes: notes || null,
        totalAmount: totalAmount.toFixed(2),
        currencyCode: currencyCode || "USD",
        cashAccountId: cashAccountId || null,
        paymentType: isCredit ? "CREDIT" : "CASH",
        depositAmount: isCredit ? depositAmt.toFixed(2) : "0",
        expensesJson: expenseRows.length > 0 ? JSON.stringify(expenseRows) : null,
      })
      .where(and(eq(factoryPosSales.id, saleId), eq(factoryPosSales.companyId, companyId)))
      .returning();

    const soldBaleIds = await insertEditedItemsTx(tx, edit);

    await rewriteSaleDaybookTx(tx, edit);

    await replaceCustomerBalanceTx(tx, edit);

    // Step 7: Replace the sale's ledger voucher whole (the legacy
    // FPOS-{sale}-{timestamp} one included) with FPOS-RCPT-{sale}.
    await postFactoryPosReceiptTx(
      tx,
      postingInput(
        companyId,
        { id: saleId, saleNumber: existingSale.saleNumber, txDate: updatedSale.txDate },
        { customerName, currencyCode, cashAccountId },
        parsedCustomerId,
        rate,
        posting
      )
    );

    // The edited sale records the bales it now takes; its cost of sales is
    // their cost (perpetual inventory, wave 8.4).
    await recordPosSaleBalesTx(tx, companyId, saleId, soldBaleIds);
    await postFactoryPosCogsTx(tx, {
      companyId,
      saleId,
      voucherDate: String(updatedSale.txDate),
      cost: await posSaleBalesCostTx(tx, companyId, saleId),
    });

    return updatedSale;
  });
}

/** Step 1: put back the bales the sale took. */
async function restoreSoldBalesTx(tx: DbTx, edit: FactoryPosSaleEdit) {
  const { companyId, saleId, existingSale } = edit;
  // Step 1: Restore the bales the sale took (wave 11: exactly those it
  // recorded; a sale from before the record falls back to the most recent
  // SOLD bales of each product at its location).
  const released = await releasePosSaleBalesTx(tx, companyId, saleId);
  const oldItems = await tx.select().from(factoryPosSaleItems).where(eq(factoryPosSaleItems.saleId, saleId));
  for (const oldItem of released.legacy ? oldItems : []) {
    if (oldItem.productId && existingSale.locationId) {
      await takeFactoryBalesTx(tx, {
        companyId,
        productId: oldItem.productId,
        locationId: existingSale.locationId,
        fromStatus: "SOLD",
        toStatus: "IN_STOCK",
        count: oldItem.quantity,
        newestFirst: true,
      });
    }
  }
}

/** Step 4: the edited lines; each takes its bales. Returns the bales sold. */
async function insertEditedItemsTx(tx: DbTx, edit: FactoryPosSaleEdit) {
  const { companyId, saleId, locationId, currencyCode, items, lines } = edit;
  const soldBaleIds: number[] = [];
  // Step 4: Insert new items and mark bales as SOLD
  for (const [index, item] of items.entries()) {
    const { qty, price } = lines[index];
    await tx.insert(factoryPosSaleItems).values({
      saleId,
      companyId,
      productId: item.productId || null,
      productName: item.productName,
      articleCode: item.articleCode || null,
      quantity: qty,
      unitPrice: price.toFixed(2),
      totalAmount: price.times(qty).toFixed(2),
      currencyCode: currencyCode || "USD",
    });

    if (item.productId && locationId) {
      const { taken, available } = await takeFactoryBalesTx(tx, {
        companyId,
        productId: item.productId,
        locationId,
        fromStatus: "IN_STOCK",
        toStatus: "SOLD",
        count: qty,
        requireAll: true,
      });
      if (taken.length < qty) {
        throw new Error(
          `INSUFFICIENT_BALE_STOCK: requested ${qty} bale(s) of "${item.productName || item.articleCode || item.productId}" at this location, only ${available} available`
        );
      }
      soldBaleIds.push(...taken);
    }
  }

  return soldBaleIds;
}

/** Step 5: the sale's BALE_SALE daybook row and its POS_EXPENSE rows. */
async function rewriteSaleDaybookTx(tx: DbTx, edit: FactoryPosSaleEdit) {
  const {
    companyId,
    saleId,
    existingSale,
    customerName,
    txDate,
    currencyCode,
    isCredit,
    totalAmount,
    expenseRows,
    rate,
  } = edit;
  // Step 5: Update factory daybook BALE_SALE entry and rebuild POS_EXPENSE entries
  await tx
    .update(factoryDaybookEntries)
    .set({
      currencyCode: currencyCode || "USD",
      amountCurrency: totalAmount.toFixed(2),
      fxRateToUsd: rate,
      amountUsd: usdAtRate(totalAmount, rate),
      txDate: txDate || existingSale.txDate,
      description: `Factory POS Sale ${existingSale.saleNumber}${customerName ? ` – ${customerName}` : ""}${isCredit ? " [CREDIT]" : ""}`,
    })
    .where(
      and(
        eq(factoryDaybookEntries.referenceTable, "factory_pos_sales"),
        eq(factoryDaybookEntries.referenceId, saleId),
        eq(factoryDaybookEntries.txType, "BALE_SALE")
      )
    );

  // Delete old expense daybook rows, then re-insert fresh ones
  await tx
    .delete(factoryDaybookEntries)
    .where(
      and(
        eq(factoryDaybookEntries.referenceTable, "factory_pos_sales"),
        eq(factoryDaybookEntries.referenceId, saleId),
        eq(factoryDaybookEntries.txType, "POS_EXPENSE")
      )
    );
  for (const exp of expenseRows) {
    await tx.insert(factoryDaybookEntries).values({
      companyId,
      txDate: txDate || existingSale.txDate,
      txType: "POS_EXPENSE",
      referenceId: saleId,
      referenceTable: "factory_pos_sales",
      description: `${exp.description || "Deduction"} – POS ${existingSale.saleNumber}${customerName ? ` (${customerName})` : ""}`,
      currencyCode: currencyCode || "USD",
      amountCurrency: exp.amount.toFixed(2),
      fxRateToUsd: rate,
      amountUsd: usdAtRate(exp.amount, rate),
    });
  }
}

/** Step 6: the customer balance rows of a credit sale. */
async function replaceCustomerBalanceTx(tx: DbTx, edit: FactoryPosSaleEdit) {
  const {
    companyId,
    saleId,
    existingSale,
    txDate,
    currencyCode,
    parsedCustomerId,
    isCredit,
    depositAmt,
    totalAmount,
  } = edit;
  // Step 6: Replace customer balance entries. The old ones always go, so an
  // edit from credit to cash (or to another customer) leaves no stale debt.
  await removeFactoryPosCustomerBalancesTx(tx, companyId, saleId);
  if (isCredit && parsedCustomerId) {
    // Re-compute running balance and re-insert
    const [balRow] = await tx
      .select({ net: sql<string>`COALESCE(SUM(debit_amount::numeric - credit_amount::numeric), 0)` })
      .from(customerBalances)
      .where(and(eq(customerBalances.customerId, parsedCustomerId), eq(customerBalances.companyId, companyId)));
    const runningBefore = toMoney(balRow?.net);
    const balAfterSale = runningBefore.plus(totalAmount);
    await tx.insert(customerBalances).values({
      companyId,
      customerId: parsedCustomerId,
      transactionDate: txDate || existingSale.txDate,
      transactionType: "SALE",
      referenceId: saleId,
      referenceType: "FACTORY_POS_SALE",
      debitAmount: totalAmount.toFixed(2),
      creditAmount: "0",
      balance: balAfterSale.toFixed(2),
      currency: currencyCode || "USD",
      description: `POS Sale ${existingSale.saleNumber} (edited)`,
    });
    if (depositAmt > 0) {
      const balAfterDeposit = balAfterSale.minus(depositAmt);
      await tx.insert(customerBalances).values({
        companyId,
        customerId: parsedCustomerId,
        transactionDate: txDate || existingSale.txDate,
        transactionType: "PAYMENT",
        referenceId: saleId,
        referenceType: "FACTORY_POS_DEPOSIT",
        debitAmount: "0",
        creditAmount: depositAmt.toFixed(2),
        balance: balAfterDeposit.toFixed(2),
        currency: currencyCode || "USD",
        description: `Deposit on POS Sale ${existingSale.saleNumber} (edited)`,
      });
    }
  }
}

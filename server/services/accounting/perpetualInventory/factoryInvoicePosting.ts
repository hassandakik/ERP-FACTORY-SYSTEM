// Extracted from ./factoryInvoice.ts
import type Decimal from "decimal.js";

import type { DbTransaction } from "../../../db";
import type { findFactoryFxRateOnOrBefore } from "../../factory/factoryFxRateOnDate";
import {
  postFactoryVoucherTx,
  type FactoryVoucherLine,
} from "../../factory/factory-voucher-posting/factoryVoucherPosting";
import { postLinkedJournalTx, type LinkedJournalLine } from "./linkedJournal";
import { defined } from "@shared/defined";

export const FACTORY_INVOICE_SOURCE = "perpetual-factory-invoice";

/** The invoice and cost lines of a factory invoice, posted in USD or in the invoice currency. */
export async function postFactoryInvoiceJournalTx(
  tx: DbTransaction,
  args: {
    companyId: number;
    orderId: number;
    order: { customer_id: number; invoice_date: string };
    invoice: string;
    number: string;
    currency: string;
    rate: NonNullable<Awaited<ReturnType<typeof findFactoryFxRateOnOrBefore>>>;
    receivable: Decimal;
    cogs: Decimal;
    zero: Decimal;
    postInventoryCost: boolean;
    accounts: Map<string, number>;
    revenueAccountId: number;
    customerAccountId: number;
  }
): Promise<number | null> {
  const { companyId, orderId, order, invoice, number, currency, rate, receivable, cogs, zero } = args;
  const { postInventoryCost, accounts, revenueAccountId, customerAccountId } = args;
  const debitReceivable = receivable.isNegative() ? zero : receivable;
  const creditReceivable = receivable.isNegative() ? receivable.negated() : zero;
  const invoiceLines: LinkedJournalLine[] = [
    {
      ledgerAccountId: customerAccountId,
      customerId: order.customer_id,
      debit: debitReceivable,
      credit: creditReceivable,
      narration: ["Factory invoice", invoice].join(" - "),
    },
    {
      ledgerAccountId: revenueAccountId,
      debit: creditReceivable,
      credit: debitReceivable,
      narration: ["Factory bale sales", invoice].join(" - "),
    },
  ];
  const costLines: LinkedJournalLine[] = postInventoryCost
    ? [
        {
          ledgerAccountId: defined(accounts.get("COGS"), "COGS system account"),
          debit: cogs,
          credit: zero,
          narration: ["Cost of bales sold", invoice].join(" - "),
        },
        {
          ledgerAccountId: defined(accounts.get("FACTORY_FINISHED_GOODS"), "FACTORY_FINISHED_GOODS system account"),
          debit: zero,
          credit: cogs,
          narration: ["Bales invoiced", invoice].join(" - "),
        },
      ]
    : [];
  const description = ["Factory invoice", invoice].join(" - ");
  const identity = { sourceType: FACTORY_INVOICE_SOURCE, sourceId: orderId };
  if (currency === "USD") {
    return postLinkedJournalTx(tx, {
      companyId,
      voucherNumber: number,
      voucherDate: order.invoice_date,
      description,
      identity,
      lines: [...invoiceLines, ...costLines],
    });
  }
  return postForeignCurrencyInvoiceTx(tx, {
    companyId,
    voucherNumber: number,
    voucherDate: order.invoice_date,
    description,
    identity,
    currency,
    rate: rate.rate,
    nativeLines: invoiceLines,
    usdLines: costLines,
  });
}

/**
 * A non-USD invoice's journal (decision 3): the receivable and revenue lines in
 * the invoice currency at the factory rate, the cost lines in USD, every line
 * normalized (USD base in debit/credit, native amounts in transaction_*).
 * The receivable and the revenue are the same native amount at the same rate,
 * and the cost lines are equal USD amounts, so the voucher balances exactly.
 */
async function postForeignCurrencyInvoiceTx(
  tx: DbTransaction,
  params: {
    companyId: number;
    voucherNumber: string;
    voucherDate: string;
    description: string;
    identity: { sourceType: string; sourceId: number };
    currency: string;
    rate: string;
    nativeLines: LinkedJournalLine[];
    usdLines: LinkedJournalLine[];
  }
): Promise<number | null> {
  const nonZero = (line: LinkedJournalLine) => !line.debit.isZero() || !line.credit.isZero();
  const lines: FactoryVoucherLine[] = [
    ...params.nativeLines.filter(nonZero).map((line) => ({ line, currency: params.currency, rate: params.rate })),
    ...params.usdLines.filter(nonZero).map((line) => ({ line, currency: "USD", rate: "1" })),
  ].map(({ line, currency, rate }) => ({
    ledgerAccountId: line.ledgerAccountId,
    customerId: line.customerId ?? null,
    debit: line.debit.toDecimalPlaces(2),
    credit: line.credit.toDecimalPlaces(2),
    narration: line.narration,
    currency,
    fxRateToUsd: rate,
  }));
  if (lines.length === 0) return null;

  // Phase 22 (C): through the engine (balance, targets, customer-ledger pair,
  // identity) with the invoice's existing posting identity and number.
  const { voucher } = await postFactoryVoucherTx(tx, {
    companyId: params.companyId,
    voucherNumber: params.voucherNumber,
    voucherDate: params.voucherDate,
    description: params.description,
    currency: params.currency,
    fxRateToUsd: params.rate,
    sourceModule: "ERP",
    source: { sourceType: params.identity.sourceType, sourceId: params.identity.sourceId, phase: "voucher" },
    lines,
  });
  return voucher.id;
}

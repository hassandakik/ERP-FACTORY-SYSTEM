// Extracted from ./voucherCreateRoutes.ts
import { assertApprovedZmwVoucherRate } from "../../services/accounting/zambiaVoucherRatePolicy";
import { captureEdgeVoucherTx } from "../../edge/edgeVoucherOutbox";
import { getErrorMessage } from "../../lib/httpHandlers";
import { db } from "../../db";
import {
  logAudit,
  getCurrentExchangeRate,
  syncEmployeeBalancesFromEntries,
  snapshotVoucherEntries,
  buildVoucherChangesForCreate,
} from "../_helpers";
import { customers } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import Decimal from "decimal.js";
import { normalizeVoucherEntryAmounts } from "../../services/accounting/currencyAmounts";
import { toMoney } from "../../lib/money";
import { PostingValidationError } from "../../services/accounting/centralPostingEngine";
import type { VoucherEntryInsertFields } from "../../services/accounting/accountingTypes";
import {
  erpRequestSourceId,
  postManualVoucherTx,
  sessionPostingActor,
} from "../../services/accounting/erpVoucherPosting";
import { stockVoucherTypeRefusal } from "../../services/accounting/stockVoucherTypes";
import {
  validateManualVoucherEntryAmounts,
  type ValidatedManualVoucherTotals,
} from "../../services/accounting/manualVoucherEntryValidation";
import type { Request, Response } from "express";

export async function handlePostVouchersWithEntriesStep1(req: Request, res: Response) {
  const { voucher, entries } = req.body;
  // Wave 12: stock adjustment types come only from POST /api/stock-adjustments.
  const stockTypeRefusal = stockVoucherTypeRefusal(voucher?.voucherType);
  if (stockTypeRefusal)
    return { done: true as const, value: res.status(stockTypeRefusal.status).json(stockTypeRefusal.body) };

  if (!req.session.currentCompanyId) {
    return { done: true as const, value: res.status(400).json({ message: "No company selected" }) };
  }

  // Validate voucher data
  if (!voucher || !entries || !Array.isArray(entries) || entries.length === 0) {
    return { done: true as const, value: res.status(400).json({ message: "Voucher and entries are required" }) };
  }

  // Payloads the central engine does not take land here, so apply its
  // amount rules: exact decimal balance, no negative or both-sided lines.
  let validatedTotals: ValidatedManualVoucherTotals;
  try {
    validatedTotals = validateManualVoucherEntryAmounts(entries, { optional: voucher.optional === true });
  } catch (validationError: unknown) {
    if (validationError instanceof PostingValidationError) {
      return {
        done: true as const,
        value: res.status(400).json({ message: validationError.message, code: validationError.code }),
      };
    }
    throw validationError;
  }

  const idempotencyHeader = String(req.get("X-Idempotency-Key") ?? "").trim();
  // Get current exchange rate before starting the transaction
  const exchangeRate = await getCurrentExchangeRate(req.session.currentCompanyId!);

  // Use the caller-supplied currency/rate if present (multi-currency create path).
  // Fall back to the current company rate (legacy USD-only path).
  const voucherCurrency: string = (voucher.currency as string | undefined) || "USD";
  const voucherHistoricalRate: string | null =
    voucherCurrency === "ZMW"
      ? await assertApprovedZmwVoucherRate(
          req.session.currentCompanyId!,
          String(voucher.voucherDate),
          voucherCurrency,
          voucher.exchangeRate
        )
      : voucher.exchangeRate != null
        ? String(voucher.exchangeRate)
        : exchangeRate != null
          ? String(exchangeRate)
          : null;

  // Create voucher + all entries atomically inside a single transaction.
  // Any thrown error automatically rolls back both the voucher row and
  // all entry rows — no manual cleanup required.
  // Phase 22 (B): an active voucher posts through the central engine (number
  // allocated there, identity = the X-Idempotency-Key header or the form's
  // display number); an optional one (off-ledger, may be unbalanced) keeps
  // the direct insert with an allocated number.
  const isOptional = voucher.optional === true;
  const { createdVoucher, createdEntries } = await db.transaction(async (tx) => {
    const builtEntries: VoucherEntryInsertFields[] = [];
    // Create voucher entries
    for (const entry of entries) {
      // Cross-field validation: when an entry references a customer/
      // supplier/employee that has a linked ledger account, fill in
      // the missing ledger so the linked-ledger view stays consistent.
      // Reject the request if the user provided a *different* ledger
      // than the one the party is linked to.
      let ledgerAccountId = entry.ledgerAccountId || null;

      if (entry.customerId) {
        // Scope the customer lookup by current company to prevent
        // cross-company customer IDs from being used in this voucher.
        const [linkedCust] = await tx
          .select({ ledgerAccountId: customers.ledgerAccountId })
          .from(customers)
          .where(and(eq(customers.id, entry.customerId), eq(customers.companyId, req.session.currentCompanyId!)))
          .limit(1);
        if (!linkedCust) {
          throw new Error(`Customer ${entry.customerId} not found in current company.`);
        }
        const linkedLedgerId = linkedCust.ledgerAccountId ?? null;
        if (linkedLedgerId) {
          if (ledgerAccountId && ledgerAccountId !== linkedLedgerId) {
            throw new Error(
              `Customer ${entry.customerId} is linked to ledger ${linkedLedgerId}, ` +
                `but the entry specifies ledger ${ledgerAccountId}. ` +
                `Use the customer's linked ledger or remove the customer reference.`
            );
          }
          ledgerAccountId = linkedLedgerId;
        }
      }

      // Normalize dual-currency fields.
      // If the caller already provides transactionCurrency (new multi-currency frontend),
      // use those fields as-is. Otherwise derive from the voucher's currency/rate.
      let dualCurrencyFields: Record<string, unknown> = {};
      if (voucherCurrency === "ZMW") {
        // ZMW voucher lines are supplied in native Kwacha. Rebuild every
        // historical USD/base field on the server; never trust caller
        // supplied base fields, rate conventions, or a currency mismatch.
        if (entry.transactionCurrency && String(entry.transactionCurrency).toUpperCase() !== "ZMW") {
          throw new PostingValidationError(
            "POSTING_CURRENCY_INVALID",
            "A ZMW voucher cannot contain an unconverted non-ZMW line."
          );
        }
        const norm = normalizeVoucherEntryAmounts({
          transactionCurrency: "ZMW",
          baseCurrency: "USD",
          transactionDebitAmount: String(entry.transactionDebitAmount ?? entry.debitAmount ?? "0"),
          transactionCreditAmount: String(entry.transactionCreditAmount ?? entry.creditAmount ?? "0"),
          historicalRate: voucherHistoricalRate,
        });
        dualCurrencyFields = {
          transactionCurrency: norm.transactionCurrency,
          transactionDebitAmount: norm.transactionDebitAmount,
          transactionCreditAmount: norm.transactionCreditAmount,
          baseDebitAmount: norm.baseDebitAmount,
          baseCreditAmount: norm.baseCreditAmount,
          historicalExchangeRate: norm.historicalExchangeRate,
          rateConvention: norm.rateConvention,
          debitAmount: norm.debitAmount,
          creditAmount: norm.creditAmount,
        };
      } else if (!entry.transactionCurrency) {
        try {
          const debitAmt = String(entry.debitAmount || "0");
          const creditAmt = String(entry.creditAmount || "0");
          if (toMoney(debitAmt).plus(toMoney(creditAmt)).gt(0)) {
            const norm = normalizeVoucherEntryAmounts({
              transactionCurrency: voucherCurrency,
              baseCurrency: "USD",
              transactionDebitAmount: debitAmt,
              transactionCreditAmount: creditAmt,
              historicalRate: voucherHistoricalRate,
            });
            dualCurrencyFields = {
              transactionCurrency: norm.transactionCurrency,
              transactionDebitAmount: norm.transactionDebitAmount,
              transactionCreditAmount: norm.transactionCreditAmount,
              baseDebitAmount: norm.baseDebitAmount,
              baseCreditAmount: norm.baseCreditAmount,
              historicalExchangeRate: norm.historicalExchangeRate,
              rateConvention: norm.rateConvention,
            };
          }
        } catch (normErr: unknown) {
          // A USD entry without a company rate can still post its amounts
          // as-is. A foreign-currency entry cannot: without a rate its
          // amount would be stored as if it were USD.
          if (voucherCurrency.toUpperCase() !== "USD") {
            throw new PostingValidationError(
              "POSTING_EXCHANGE_RATE_REQUIRED",
              `Cannot post a ${voucherCurrency} voucher without a valid exchange rate: ${getErrorMessage(normErr)}`
            );
          }
        }
      } else {
        // Caller provided full dual-currency data (new frontend)
        dualCurrencyFields = {
          transactionCurrency: entry.transactionCurrency,
          transactionDebitAmount: entry.transactionDebitAmount ?? null,
          transactionCreditAmount: entry.transactionCreditAmount ?? null,
          baseDebitAmount: entry.baseDebitAmount ?? null,
          baseCreditAmount: entry.baseCreditAmount ?? null,
          historicalExchangeRate: entry.historicalExchangeRate ?? null,
          rateConvention: entry.rateConvention ?? null,
        };
      }

      builtEntries.push({
        ledgerAccountId,
        bankAccountId: entry.bankAccountId || null,
        fixedAssetId: entry.fixedAssetId || null,
        supplierId: entry.supplierId || null,
        employeeId: entry.employeeId || null,
        customerId: entry.customerId || null,
        factorySupplierId: entry.factorySupplierId || null,
        debitAmount: entry.debitAmount || "0",
        creditAmount: entry.creditAmount || "0",
        narration: entry.narration || null,
        ...dualCurrencyFields,
      });
    }

    const posted = await postManualVoucherTx(tx, {
      companyId: req.session.currentCompanyId!,
      locationId: voucher.locationId || null,
      voucherType: voucher.voucherType,
      voucherDate: voucher.voucherDate,
      description: voucher.description || null,
      currency: voucherCurrency,
      exchangeRate: voucherHistoricalRate,
      optional: isOptional,
      optionalTotalAmount: Decimal.max(validatedTotals.debitTotal, validatedTotals.creditTotal).toFixed(2),
      entries: builtEntries,
      source: {
        type: "manual-voucher",
        id: `${req.session.currentCompanyId}:${idempotencyHeader || String(voucher.voucherNumber ?? "") || erpRequestSourceId(req)}`,
      },
      actor: sessionPostingActor(req, "Voucher with entries"),
    });
    if (posted.replayed) return { createdVoucher: posted.voucher, createdEntries: posted.entries };
    const txVoucher = posted.voucher;
    const txEntries = posted.entries;

    // Sync employee balances from voucher entries (only for non-optional
    // vouchers), in this transaction (wave 12).
    if (!txVoucher.optional) {
      await syncEmployeeBalancesFromEntries(txEntries, req.session.currentCompanyId!, false, tx);
    }

    // Wave 16 (B): the creation is audited in this transaction.
    const createEntriesSnap = await snapshotVoucherEntries(txEntries, tx);
    await logAudit(
      {
        userId: req.session.userId!,
        username: req.session.username || "unknown",
        companyId: req.session.currentCompanyId!,
        action: "create",
        tableName: "vouchers",
        recordId: txVoucher.id,
        recordIdentifier: txVoucher.voucherNumber,
        changes: buildVoucherChangesForCreate(txVoucher, createEntriesSnap),
      },
      tx
    );

    // Atomic source evidence for the LAN voucher synchronization program.
    // Never tell the user this has been posted to the cloud.
    await captureEdgeVoucherTx(tx, {
      companyId: req.session.currentCompanyId!,
      actorUserId: String(req.session.userId),
      localVoucherId: txVoucher.id,
      requestId: idempotencyHeader || null,
      voucher: txVoucher,
      entries: txEntries,
    });

    return { createdVoucher: txVoucher, createdEntries: txEntries };
  });
  return { done: false as const, createdVoucher, createdEntries };
}

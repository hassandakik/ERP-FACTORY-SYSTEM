/**
 * POST /api/vouchers/with-entries as a service: build the lines (linked customer
 * ledgers, dual-currency fields), post through the central engine, sync employee
 * balances, audit and capture edge evidence, all in one transaction.
 *
 * Replaces the route step `prepareVoucherWithEntriesCreate(req, res)` that returned a
 * `{ done, value }` sentinel (audit item 4.2). The route parses and validates the
 * request; this function takes typed input, returns the posted voucher and lines and
 * throws (PostingValidationError, HttpError from the rate policy, Error) on refusal.
 */
import Decimal from "decimal.js";
import { and, eq } from "drizzle-orm";
import { customers } from "@shared/schema";
import { db, type DbTransaction } from "../../../db";
import { captureEdgeVoucherTx } from "../../../edge/edgeVoucherOutbox";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { toMoney } from "../../../lib/money";
// Upward imports kept from the original route step; relocating server/routes/helpers
// into services is a separate audit item (A6).
import { logAudit } from "../../../routes/helpers/auditWriteAdapter";
import { buildVoucherChangesForCreate, snapshotVoucherEntries } from "../../../routes/helpers/auditHelpers";
import { syncEmployeeBalancesFromEntries } from "../../../routes/helpers/employeeHelpers";
import { getCurrentExchangeRate } from "../../../routes/helpers/exchangeRateHelpers";
import type { VoucherEntryInsertFields } from "../account/accountingTypes";
import { PostingValidationError, type PostingActor } from "../centralPostingEngine";
import { normalizeVoucherEntryAmounts } from "../currencyAmounts";
import { postManualVoucherTx } from "../erp-voucher-posting/erpVoucherPosting";
import type { ManualVoucherEntryAmountInput, ValidatedManualVoucherTotals } from "../manualVoucherEntryValidation";
import { assertApprovedZmwVoucherRate } from "../zambia/zambiaVoucherRatePolicy";

type RequestValue = number | string | null | undefined;

/** The voucher header as received (validated by the route's schema). */
export interface VoucherWithEntriesHeader {
  voucherNumber?: RequestValue;
  voucherType?: string | null;
  voucherDate?: string | null;
  description?: string | null;
  optional?: boolean;
  currency?: string | null;
  exchangeRate?: RequestValue;
  locationId?: RequestValue;
}

/** One line as received (validated by the route's schema). */
export interface VoucherWithEntriesLine extends ManualVoucherEntryAmountInput {
  ledgerAccountId?: RequestValue;
  bankAccountId?: RequestValue;
  fixedAssetId?: RequestValue;
  supplierId?: RequestValue;
  employeeId?: RequestValue;
  customerId?: RequestValue;
  factorySupplierId?: RequestValue;
  debitAmount?: RequestValue;
  creditAmount?: RequestValue;
  narration?: string | null;
  transactionCurrency?: string | null;
  transactionDebitAmount?: RequestValue;
  transactionCreditAmount?: RequestValue;
  baseDebitAmount?: RequestValue;
  baseCreditAmount?: RequestValue;
  historicalExchangeRate?: RequestValue;
  rateConvention?: string | null;
}

export interface VoucherWithEntriesCreateInput {
  companyId: number;
  /** Signed-in user, for the audit row and edge evidence. */
  user: { userId: string; username: string };
  actor: PostingActor;
  /** Posting identity: `${companyId}:${idempotency key | voucher number | request id}`. */
  sourceId: string;
  /** The X-Idempotency-Key header, when sent (edge evidence request id). */
  idempotencyKey: string | null;
  voucher: VoucherWithEntriesHeader;
  entries: VoucherWithEntriesLine[];
  /** Result of validateManualVoucherEntryAmounts on `entries`. */
  validatedTotals: ValidatedManualVoucherTotals;
}

export async function createVoucherWithEntries(input: VoucherWithEntriesCreateInput) {
  const { companyId, voucher, entries, validatedTotals } = input;
  const { voucherCurrency, voucherHistoricalRate } = await voucherCurrencyAndRate(companyId, voucher);

  // Create voucher + all entries atomically inside a single transaction.
  // Phase 22 (B): an active voucher posts through the central engine (number
  // allocated there, identity = the X-Idempotency-Key header or the form's
  // display number); an optional one (off-ledger, may be unbalanced) keeps
  // the direct insert with an allocated number.
  const isOptional = voucher.optional === true;
  return db.transaction(async (tx) => {
    const builtEntries = await buildVoucherLinesTx(tx, companyId, entries, voucherCurrency, voucherHistoricalRate);

    const posted = await postManualVoucherTx(tx, {
      companyId,
      locationId: (voucher.locationId as number | null | undefined) || null,
      voucherType: voucher.voucherType as string,
      voucherDate: voucher.voucherDate as string,
      description: voucher.description || null,
      currency: voucherCurrency,
      exchangeRate: voucherHistoricalRate,
      optional: isOptional,
      optionalTotalAmount: Decimal.max(validatedTotals.debitTotal, validatedTotals.creditTotal).toFixed(2),
      entries: builtEntries,
      source: { type: "manual-voucher", id: input.sourceId },
      actor: input.actor,
    });
    if (posted.replayed) return { createdVoucher: posted.voucher, createdEntries: posted.entries };
    const txVoucher = posted.voucher;
    const txEntries = posted.entries;

    await recordCreatedVoucherTx(tx, input, txVoucher, txEntries);
    return { createdVoucher: txVoucher, createdEntries: txEntries };
  });
}

/** The voucher currency and the historical rate its lines post at. */
async function voucherCurrencyAndRate(
  companyId: number,
  voucher: VoucherWithEntriesHeader
): Promise<{ voucherCurrency: string; voucherHistoricalRate: string | null }> {
  // Get current exchange rate before starting the transaction
  const exchangeRate = await getCurrentExchangeRate(companyId);

  // Use the caller-supplied currency/rate if present (multi-currency create path).
  // Fall back to the current company rate (legacy USD-only path).
  const voucherCurrency: string = voucher.currency || "USD";
  const voucherHistoricalRate: string | null =
    voucherCurrency === "ZMW"
      ? await assertApprovedZmwVoucherRate(
          companyId,
          String(voucher.voucherDate),
          voucherCurrency,
          voucher.exchangeRate
        )
      : voucher.exchangeRate != null
        ? String(voucher.exchangeRate)
        : exchangeRate != null
          ? String(exchangeRate)
          : null;
  return { voucherCurrency, voucherHistoricalRate };
}

/** Insert fields for each line, with a customer's linked ledger filled in. */
async function buildVoucherLinesTx(
  tx: DbTransaction,
  companyId: number,
  entries: VoucherWithEntriesLine[],
  voucherCurrency: string,
  voucherHistoricalRate: string | null
): Promise<VoucherEntryInsertFields[]> {
  const builtEntries: VoucherEntryInsertFields[] = [];
  for (const entry of entries) {
    // Cross-field validation: when an entry references a customer that has a
    // linked ledger account, fill in the missing ledger so the linked-ledger
    // view stays consistent. Reject a *different* ledger than the linked one.
    let ledgerAccountId = entry.ledgerAccountId || null;

    if (entry.customerId) {
      // Scope the customer lookup by current company to prevent
      // cross-company customer IDs from being used in this voucher.
      const [linkedCust] = await tx
        .select({ ledgerAccountId: customers.ledgerAccountId })
        .from(customers)
        .where(and(eq(customers.id, entry.customerId as number), eq(customers.companyId, companyId)))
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
      ...dualCurrencyFields(entry, voucherCurrency, voucherHistoricalRate),
      // Request values pass through as received, exactly as the route step did.
    } as VoucherEntryInsertFields);
  }
  return builtEntries;
}

type CreatedVoucherRows = Awaited<ReturnType<typeof postManualVoucherTx>>;

/** Employee balances, the audit row and the edge evidence, in the posting transaction. */
async function recordCreatedVoucherTx(
  tx: DbTransaction,
  input: VoucherWithEntriesCreateInput,
  txVoucher: CreatedVoucherRows["voucher"],
  txEntries: CreatedVoucherRows["entries"]
): Promise<void> {
  const { companyId } = input;
  // Sync employee balances from voucher entries (only for non-optional
  // vouchers), in this transaction (wave 12).
  if (!txVoucher.optional) {
    await syncEmployeeBalancesFromEntries(txEntries, companyId, false, tx);
  }

  // Wave 16 (B): the creation is audited in this transaction.
  const createEntriesSnap = await snapshotVoucherEntries(txEntries, tx);
  await logAudit(
    {
      userId: input.user.userId,
      username: input.user.username,
      companyId,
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
    companyId,
    actorUserId: input.user.userId,
    localVoucherId: txVoucher.id,
    requestId: input.idempotencyKey,
    voucher: txVoucher,
    entries: txEntries,
  });
}

/**
 * Normalize the dual-currency fields of one line. A caller that already provides
 * transactionCurrency (new multi-currency frontend) is used as-is; otherwise the
 * fields derive from the voucher's currency and rate.
 */
function dualCurrencyFields(
  entry: VoucherWithEntriesLine,
  voucherCurrency: string,
  voucherHistoricalRate: string | null
): Record<string, unknown> {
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
    return {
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
  }
  if (!entry.transactionCurrency) {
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
        return {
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
    return {};
  }
  // Caller provided full dual-currency data (new frontend)
  return {
    transactionCurrency: entry.transactionCurrency,
    transactionDebitAmount: entry.transactionDebitAmount ?? null,
    transactionCreditAmount: entry.transactionCreditAmount ?? null,
    baseDebitAmount: entry.baseDebitAmount ?? null,
    baseCreditAmount: entry.baseCreditAmount ?? null,
    historicalExchangeRate: entry.historicalExchangeRate ?? null,
    rateConvention: entry.rateConvention ?? null,
  };
}

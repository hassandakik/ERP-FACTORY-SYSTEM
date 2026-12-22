/** Controlled, audited replacement of an automatic FX journal (date or USD amounts). */
import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { resultRows } from "../../../lib/queryResult";
import { writeAuditEvent } from "../../audit";
import { type FxUsdAdjustmentOverride } from "./fxCorrectionAmountOverrides";
import { createDatabasePostingDependencies } from "../database-posting-dependencies/databasePostingDependencies";
import { postErpEntriesTx } from "../erp-voucher-posting/erpVoucherPosting";
import { FX_REVALUATION_SOURCE_TYPE } from "../fxRevaluationPosting";
import { ensureSystemAccounts } from "../system-accounts/systemAccounts";
import { companyClosedThroughTx, reverseVoucherTx } from "../voucherCorrection";
import { loadFxCorrectionSource, FxCorrectionError } from "./loadFxCorrectionSource";
export { FxCorrectionError } from "./loadFxCorrectionSource";
import { buildFxCorrectionPreview } from "./buildFxCorrectionPreview";
export type { FxCorrectionLine, FxCorrectionPreview } from "./buildFxCorrectionPreview";

export async function previewFxCorrection(
  companyId: number,
  voucherId: number,
  date: string,
  amountOverrides: readonly FxUsdAdjustmentOverride[] = []
) {
  const fxCorrectionSource = await loadFxCorrectionSource(companyId, voucherId, date);
  const { targetDate, source, originalEntries, originalDate, reversalDate, today, blockers, valuation, rates } =
    fxCorrectionSource;
  return buildFxCorrectionPreview(
    { valuation, blockers, rates, targetDate, source, originalDate, reversalDate, originalEntries, today },
    amountOverrides,
    voucherId
  );
}

export async function applyFxCorrection(input: {
  companyId: number;
  voucherId: number;
  targetDate: string;
  previewKey: string;
  amountOverrides?: readonly FxUsdAdjustmentOverride[];
  reason: string;
  actor: { userId: string; username: string };
}) {
  if (!input.reason || input.reason.trim().length < 10) {
    throw new FxCorrectionError(
      400,
      "FX_CORRECTION_REASON_REQUIRED",
      "Provide an audit reason of at least 10 characters."
    );
  }
  return db.transaction(async (tx) => {
    const lockKey = "fx-unrealized-revaluation:" + input.companyId;
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`);
    const { preview, entries } = await previewFxCorrection(
      input.companyId,
      input.voucherId,
      input.targetDate,
      input.amountOverrides
    );
    validateCorrectionReview(preview, input);
    const status = (await ensureSystemAccounts(tx, input.companyId, ["FX-REVALUATION"]))[0];
    if (!status || !("accountId" in status) || !isUsableAccountStatus(status.state)) {
      throw new FxCorrectionError(
        409,
        "FX_CORRECTION_COUNTER_INVALID",
        "FX Revaluation Gain/Loss must have the correct account classification."
      );
    }
    const nowClosed = await companyClosedThroughTx(tx, input.companyId);
    if (nowClosed && (preview.targetDate <= nowClosed || preview.reversalDate <= nowClosed)) {
      throw new FxCorrectionError(409, "FX_CORRECTION_PERIOD_CLOSED", "Accounting period was closed.");
    }
    const net = new Decimal(preview.netGainUsd);

    const balanceRevaluation = () => {
      if (!net.isZero()) {
        const amount = net.abs().toFixed(2),
          gain = net.gt(0);
        entries.push({
          ledgerAccountId: status.accountId,
          debitAmount: gain ? "0" : amount,
          creditAmount: gain ? amount : "0",
          narration: gain ? "Unrealized FX gain (dated correction)" : "Unrealized FX loss (dated correction)",
          transactionCurrency: "USD",
          transactionDebitAmount: gain ? "0" : amount,
          transactionCreditAmount: gain ? amount : "0",
          baseDebitAmount: gain ? "0" : amount,
          baseCreditAmount: gain ? amount : "0",
          historicalExchangeRate: "1.0000000000",
          rateConvention: "IDENTITY",
        });
      }
    };
    balanceRevaluation();
    // One transaction: if the replacement fails, the exact original reversal
    // and the audit writes are also rolled back.
    const reversed = await reverseVoucherTx(
      tx,
      {
        voucherId: input.voucherId,
        companyId: input.companyId,
        reversalDate: preview.reversalDate,
        reason: input.reason,
        actor: input.actor,
      },
      createDatabasePostingDependencies()
    );
    const { n } = resultRows<{ n: string }>(
      await tx.execute(sql`
      SELECT COUNT(*)::text AS n FROM accounting_posting_requests
       WHERE company_id=${input.companyId} AND source_type=${FX_REVALUATION_SOURCE_TYPE}
    `)
    )[0] ?? { n: "0" };
    const corrected = await postErpEntriesTx(tx, {
      companyId: input.companyId,
      voucherType: "Journal",
      voucherDate: preview.targetDate,
      effectiveDate: preview.targetDate,
      description:
        "Corrected automatic FX revaluation for " +
        preview.targetDate +
        " (replaces " +
        preview.originalVoucherNumber +
        ")",
      currency: "USD",
      source: {
        type: FX_REVALUATION_SOURCE_TYPE,
        id: input.companyId + ":" + preview.targetDate,
        revision: Number(n) + 1,
      },
      actor: { ...input.actor, reason: input.reason },
      entries,
    });
    await writeAuditEvent(
      {
        companyId: input.companyId,
        userId: input.actor.userId,
        username: input.actor.username,
        action: "repair",
        tableName: "vouchers",
        reason: input.reason,
        recordId: input.voucherId,
        recordIdentifier: preview.originalVoucherNumber,
        changes: {
          fxCorrection: {
            new: {
              originalVoucherId: input.voucherId,
              reversalVoucherId: reversed.reversal.id,
              replacementVoucherId: corrected.voucher.id,
              targetDate: preview.targetDate,
              previewKey: preview.previewKey,
              bookOverrideKeys: preview.bookOverrideKeys,
              reason: input.reason,
              manualUsdAdjustments: buildManualUsdAdjustments(preview),
            },
          },
        },
      },
      tx
    );
    return {
      originalVoucherNumber: preview.originalVoucherNumber,
      reversalVoucherNumber: reversed.reversal.voucherNumber,
      correctedVoucherNumber: corrected.voucher.voucherNumber,
      correctedVoucherId: corrected.voucher.id,
      targetDate: preview.targetDate,
    };
  });
}

function buildManualUsdAdjustments(preview: import("./buildFxCorrectionPreview").FxCorrectionPreview) {
  return preview.lines
    .filter((line) => line.manuallyOverridden)
    .map((line) => ({
      accountKind: line.accountKind,
      accountId: line.accountId,
      currency: line.currency,
      automaticUsd: line.automaticAdjustmentUsd,
      approvedUsd: line.adjustmentUsd,
    }));
}

function isUsableAccountStatus(status: string) {
  return ["ok", "created", "reused_by_name"].includes(status);
}

function validateCorrectionReview(
  preview: Awaited<ReturnType<typeof previewFxCorrection>>["preview"],
  input: Parameters<typeof applyFxCorrection>[0]
) {
  if (
    preview.lines.some((line) => line.manuallyOverridden) &&
    (input.reason.trim().length < 20 || input.reason.trim() === "FX revaluation posted on the wrong business date")
  ) {
    throw new FxCorrectionError(
      400,
      "FX_CORRECTION_OVERRIDE_REASON_REQUIRED",
      "Explain why the manually adjusted USD amounts differ from the automatic calculation."
    );
  }
  if (preview.status !== "ready" || preview.previewKey !== input.previewKey) {
    throw new FxCorrectionError(
      409,
      "FX_CORRECTION_PREVIEW_STALE",
      "The rate, voucher or ledger changed. Refresh the preview before confirming."
    );
  }
  if (preview.targetDate === preview.originalDate && !preview.lines.some((line) => line.manuallyOverridden)) {
    throw new FxCorrectionError(400, "FX_CORRECTION_NO_AMOUNT_CHANGE", "Change at least one USD amount before saving.");
  }
}

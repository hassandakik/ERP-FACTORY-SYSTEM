import { logger } from "../../lib/logger";
import type { DatabaseOrTransaction, DbTransaction } from "../../db";
import { VoucherCorrectionError } from "../factory/factoryVoucherCorrection";
import { calcPoAmountsExact, type PoAmountFields } from "./poAmounts";
import { toMoney, type MoneyInput } from "../../lib/money";
import {
  resolveIntercoParentVoucher,
  type LegacyPoJournalMatch,
  type IntercoFreightOpts,
  type SyncIntercoResult,
} from "./resolveIntercoParentVoucher";
import { updateIntercoParentVoucherAmount } from "./updateIntercoParentVoucherAmount";

// ──────────────────────────────────────────────────────────────────────────────
// Centralised PO amount calculator — single source of truth for gross/interco
// totals. All PATCH routes and repair endpoints call this so the formula
// cannot drift between them.
// ──────────────────────────────────────────────────────────────────────────────
interface PoAmounts {
  grossTotal: number; // full gross — used for local subsidiary voucher
  intercoTotal: number; // supplier share — used for INTERCO-PARENT voucher
  freightPaidBy: string;
  freight: number;
}

type EntryAmounts = { debitAmount: string | null; creditAmount: string | null };
/** A voucher entry that only debits. */
export const isDebitOnlyEntry = (e: EntryAmounts) => toMoney(e.debitAmount).gt(0) && toMoney(e.creditAmount).isZero();
/** A voucher entry that only credits. */
export const isCreditOnlyEntry = (e: EntryAmounts) => toMoney(e.creditAmount).gt(0) && toMoney(e.debitAmount).isZero();

export function calcPoAmounts(po: PoAmountFields): PoAmounts {
  const exact = calcPoAmountsExact(po);
  return {
    grossTotal: exact.grossTotal.toNumber(),
    intercoTotal: exact.intercoTotal.toNumber(),
    freightPaidBy: exact.freightPaidBy,
    freight: exact.freight.toNumber(),
  };
}

export async function syncIntercoParentVoucher(
  dbOrTx: DatabaseOrTransaction,
  poNumbers: string | string[],
  grossTotal: MoneyInput,
  containerNumber?: string,
  freightOpts?: IntercoFreightOpts,
  verifiedParentCompanyId?: number,
  verifiedSubsidiaryCompanyId?: number,
  legacyPoMatch?: LegacyPoJournalMatch
): Promise<SyncIntercoResult> {
  // A voucher's entry rewrites must commit together (balanced-voucher check runs at COMMIT).
  if ("rollback" in dbOrTx) {
    return syncIntercoParentVoucherOn(
      dbOrTx,
      poNumbers,
      grossTotal,
      containerNumber,
      freightOpts,
      verifiedParentCompanyId,
      verifiedSubsidiaryCompanyId,
      legacyPoMatch
    );
  }
  try {
    return await dbOrTx.transaction((tx) =>
      syncIntercoParentVoucherOn(
        tx,
        poNumbers,
        grossTotal,
        containerNumber,
        freightOpts,
        verifiedParentCompanyId,
        verifiedSubsidiaryCompanyId,
        legacyPoMatch
      )
    );
  } catch (err) {
    if (err instanceof VoucherCorrectionError) throw err;
    logger.error("[syncIntercoParentVoucher] Error syncing parent INTERCO voucher:", { error: err });
    throw err;
  }
}

async function syncIntercoParentVoucherOn(
  dbOrTx: DatabaseOrTransaction,
  poNumbers: string | string[],
  grossTotal: MoneyInput,
  containerNumber?: string,
  freightOpts?: IntercoFreightOpts,
  verifiedParentCompanyId?: number,
  verifiedSubsidiaryCompanyId?: number,
  legacyPoMatch?: LegacyPoJournalMatch
): Promise<SyncIntercoResult> {
  // Amounts stay exact: numeric(20, 2) totals above about 10^15 have no cents left as numbers.
  const gross = toMoney(grossTotal);
  const freight = toMoney(freightOpts?.freightAmount);
  const hasFreight = !!freightOpts && freight.greaterThan(0);
  const amountStr = gross.toFixed(2);
  const intercoTotal = hasFreight ? gross.minus(freight) : gross;
  // Always a transaction here (syncIntercoParentVoucher opens one).
  const tx = dbOrTx as DbTransaction;
  try {
    const intercoParentVoucherResult = await resolveIntercoParentVoucher({
      verifiedParentCompanyId,
      amountStr,
      poNumbers,
      containerNumber,
      dbOrTx,
      verifiedSubsidiaryCompanyId,
      legacyPoMatch,
      tx,
      freightOpts,
      hasFreight,
      freight,
    });
    if (intercoParentVoucherResult.done) return intercoParentVoucherResult.value;
    const { parentVoucher, nums, parentCompanyId, recoveredUnnamedLegacy } = intercoParentVoucherResult;

    return await updateIntercoParentVoucherAmount(
      { parentVoucher, recoveredUnnamedLegacy, nums, parentCompanyId },
      dbOrTx,
      gross,
      freightOpts,
      hasFreight,
      freight,
      containerNumber,
      amountStr,
      tx,
      intercoTotal
    );
  } catch (err) {
    // A refused edit (closed period) is the caller's answer, not a missing voucher.
    if (err instanceof VoucherCorrectionError) throw err;
    logger.error("[syncIntercoParentVoucher] Error syncing parent INTERCO voucher:", { error: err });
    throw err;
  }
}

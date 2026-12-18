import { logger } from "../../lib/logger";
import type { Request, Response, NextFunction } from "express";
import { db } from "../../db";
import { sql } from "drizzle-orm";
import type { DatabaseOrTransaction, DbTransaction } from "../../db";
import { VoucherCorrectionError } from "../../services/factory/factoryVoucherCorrection";
import type Decimal from "decimal.js";
import { toMoney, type MoneyInput } from "../../lib/money";
import {
  resolveIntercoParentVoucher,
  type LegacyPoJournalMatch,
  type IntercoFreightOpts,
  type SyncIntercoResult,
} from "./resolveIntercoParentVoucher";
export type { LegacyPoJournalMatch } from "./resolveIntercoParentVoucher";
import { updateIntercoParentVoucherAmount } from "./updateIntercoParentVoucherAmount";
export { differsByMoreThanTolerance } from "./updateIntercoParentVoucherAmount";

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

type PoAmountFields = {
  itemsTotal?: MoneyInput;
  freight?: MoneyInput;
  surcharge?: MoneyInput;
  fumigation?: MoneyInput;
  documentCharges?: MoneyInput;
  discount?: MoneyInput;
  otherCharges?: MoneyInput;
  freightPaidBy?: string | null;
};

type EntryAmounts = { debitAmount: string | null; creditAmount: string | null };
/** A voucher entry that only debits. */
export const isDebitOnlyEntry = (e: EntryAmounts) => toMoney(e.debitAmount).gt(0) && toMoney(e.creditAmount).isZero();
/** A voucher entry that only credits. */
export const isCreditOnlyEntry = (e: EntryAmounts) => toMoney(e.creditAmount).gt(0) && toMoney(e.debitAmount).isZero();

/** calcPoAmounts as exact decimals, for callers that store or compare the totals. */
export function calcPoAmountsExact(po: PoAmountFields): {
  grossTotal: Decimal;
  intercoTotal: Decimal;
  freightPaidBy: string;
  freight: Decimal;
} {
  const freight = toMoney(po.freight);
  const freightPaidBy = po.freightPaidBy ?? "supplier";
  const grossTotal = toMoney(po.itemsTotal)
    .plus(freight)
    .plus(toMoney(po.surcharge))
    .plus(toMoney(po.fumigation))
    .plus(toMoney(po.documentCharges))
    .minus(toMoney(po.discount))
    .plus(toMoney(po.otherCharges));
  // intercoTotal is the supplier's share: excludes freight when it's paid
  // by the subsidiary itself ("own") or by the parent company ("parent").
  const intercoTotal =
    (freightPaidBy === "own" || freightPaidBy === "parent") && freight.gt(0) ? grossTotal.minus(freight) : grossTotal;
  return { grossTotal, intercoTotal, freightPaidBy, freight };
}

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

// syncIntercoFreightParentVoucher removed — freight is now recorded directly
// inside the purchase voucher (DR Purchases / CR freightParentAccountId).
// No separate INTERCO-FREIGHT voucher is created. Legacy ones are deleted
// by the sync-all cleanup below.

// ──────────────────────────────────────────────────────────────────────────────
// requireNonSP — blocks Supplier Partner companies from using ERP container
// accounting routes (they must use /api/sp/* endpoints instead).
// Does a single DB read; result is not cached — intentional for correctness.
// ──────────────────────────────────────────────────────────────────────────────
export async function requireNonSP(req: Request, res: Response, next: NextFunction) {
  const companyId = req.session?.currentCompanyId;
  if (!companyId) return next(); // let requireAuth handle missing session

  try {
    const rows = await db.execute(sql`SELECT company_type FROM companies WHERE id = ${companyId} LIMIT 1`);
    const row = rows.rows?.[0] as { company_type: string } | undefined;
    if (row?.company_type === "supplier_partner") {
      return res.status(403).json({
        message: "Supplier Partner companies must use the SP container/offload workflow (/api/sp/*).",
      });
    }
    next();
  } catch (err: unknown) {
    next(err);
  }
}

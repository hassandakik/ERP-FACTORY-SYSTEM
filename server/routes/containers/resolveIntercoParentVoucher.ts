// Extracted from ./containerHelpers.ts
import { utcToday } from "../../lib/dateUtils";
import { logger } from "../../lib/logger";
import { vouchers, voucherEntries, intercompanyPosConfigs } from "@shared/schema";
import { eq, and, isNull } from "drizzle-orm";
import type { DatabaseOrTransaction, DbTransaction } from "../../db";
import {
  postFactoryVoucherTx,
  usdLineAmounts,
} from "../../services/factory/factory-voucher-posting/factoryVoucherPosting";
import { VoucherCorrectionError, editPostedFactoryVoucherTx } from "../../services/factory/factoryVoucherCorrection";
import type Decimal from "decimal.js";
import { toMoney, type MoneyInput } from "../../lib/money";
import { containerHelpersStep } from "./containerHelpersStep";

// ──────────────────────────────────────────────────────────────────────────────
// Inter-company sync helper
// When a subsidiary PO is edited (amount or container number), the matching
// INTERCO-PARENT-{poNumber} voucher in the parent company must also be updated.
// Only writes to the DB when the stored amount actually differs (idempotent).
// ──────────────────────────────────────────────────────────────────────────────
export interface SyncIntercoResult {
  found: boolean;
  updated: boolean;
  voucherId?: number;
  amount: string;
  oldAmount?: string;
}

export type LegacyPoJournalMatch = {
  purchaseOrderId: number;
  supplierId: number;
  originalVoucherDate: string;
  originalVoucherTotal: MoneyInput;
};

export type IntercoFreightOpts = {
  freightAmount: MoneyInput;
  freightParentAccountId: number;
  subsidiaryCompanyId?: number; // needed for fallback freight journal when no INTERCO-PARENT exists
};

export async function resolveIntercoParentVoucher({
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
}: ParentVoucherLookup) {
  const chl1 = await containerHelpersStep({
    verifiedParentCompanyId,
    amountStr,
    poNumbers,
    containerNumber,
    dbOrTx,
    verifiedSubsidiaryCompanyId,
    legacyPoMatch,
    tx,
  });
  if (chl1.done) return { done: true as const, value: chl1.value satisfies Awaited<Promise<SyncIntercoResult>> };
  const { parentVoucher, nums, parentCompanyId, recoveredUnnamedLegacy } = chl1;

  if (!parentVoucher) {
    // A verified subsidiary must never silently succeed or manufacture a
    // second journal if the original parent entry cannot be located.
    if (verifiedParentCompanyId) {
      logger.warn(
        `[syncIntercoParentVoucher] Required parent journal missing: PO(s) ${nums.join(", ")} container ${containerNumber ?? "unknown"}`
      );
      return {
        done: true as const,
        value: { found: false, updated: false, amount: amountStr } satisfies Awaited<Promise<SyncIntercoResult>>,
      };
    }
    // ── Fallback: no INTERCO-PARENT voucher exists for this PO.
    // When freight opts + subsidiary company ID are provided, create (or update) a
    // standalone PARENT-FREIGHT- journal in the parent company so the freight
    // is still credited to the configured account.
    if (
      freightOpts &&
      hasFreight &&
      freightOpts.subsidiaryCompanyId &&
      freightOpts.subsidiaryCompanyId !== parentCompanyId
    ) {
      const findPrimaryVoucher = async (subsidiaryCompanyId: number) => {
        try {
          const primaryPoNum = nums[0];
          const fallbackVoucherNum = `PARENT-FREIGHT-${primaryPoNum}`;
          const freightAmtStr = freight.toFixed(2);

          // Look up the interco config to get the subsidiary receivable account (DR side).
          const [icCfg] = await dbOrTx
            .select({ destIntercoAccountId: intercompanyPosConfigs.destIntercoAccountId })
            .from(intercompanyPosConfigs)
            .where(eq(intercompanyPosConfigs.sourceCompanyId, subsidiaryCompanyId))
            .limit(1);
          const drAccountId = icCfg?.destIntercoAccountId ?? null;

          // Check if fallback voucher already exists (idempotent).
          const [existingFallback] = await dbOrTx
            .select({ id: vouchers.id })
            .from(vouchers)
            .where(
              and(
                eq(vouchers.companyId, parentCompanyId),
                isNull(vouchers.deletedAt),
                eq(vouchers.voucherNumber, fallbackVoucherNum)
              )
            )
            .limit(1);

          if (existingFallback) {
            // Update existing fallback voucher entries (phase 22 C: an audited
            // open-period edit; refused with 409 in a closed period).
            await editPostedFactoryVoucherTx(
              tx,
              {
                companyId: parentCompanyId,
                voucherIds: [existingFallback.id],
                reason: "parent-freight-journal-resync",
              },
              async () => {
                await tx
                  .update(vouchers)
                  .set({ totalAmount: freightAmtStr })
                  .where(eq(vouchers.id, existingFallback.id));
                const fbEntries = await tx
                  .select()
                  .from(voucherEntries)
                  .where(eq(voucherEntries.voucherId, existingFallback.id));
                for (const fe of fbEntries) {
                  if (toMoney(fe.debitAmount).greaterThan(0)) {
                    await tx
                      .update(voucherEntries)
                      .set(usdLineAmounts(freightAmtStr, 0))
                      .where(eq(voucherEntries.id, fe.id));
                  } else if (toMoney(fe.creditAmount).greaterThan(0)) {
                    await tx
                      .update(voucherEntries)
                      .set({
                        ...usdLineAmounts(0, freightAmtStr),
                        ledgerAccountId: freightOpts.freightParentAccountId,
                        narration: `Freight - ${nums.join(", ")}${containerNumber ? ` (${containerNumber})` : ""}`,
                      })
                      .where(eq(voucherEntries.id, fe.id));
                  }
                }
              }
            );
            logger.info(
              `[syncIntercoParentVoucher] Updated fallback PARENT-FREIGHT journal #${existingFallback.id} for PO(s) ${nums.join(", ")}`
            );
            return {
              value: {
                done: true as const,
                value: {
                  found: true,
                  updated: true,
                  voucherId: existingFallback.id,
                  amount: freightAmtStr,
                } satisfies Awaited<Promise<SyncIntercoResult>>,
              },
            };
          } else {
            // Create new fallback voucher — through the engine (phase 22 C); with
            // no receivable account configured it would be one-sided and is refused.
            const today = utcToday();
            const freightNarration = `Freight - ${nums.join(", ")}${containerNumber ? ` (${containerNumber})` : ""}`;
            const { voucher: newFV } = await postFactoryVoucherTx(tx, {
              companyId: parentCompanyId,
              voucherNumber: fallbackVoucherNum,
              voucherDate: today,
              description: `Parent freight - ${nums.join(", ")}${containerNumber ? ` (${containerNumber})` : ""}`,
              sourceModule: "ERP",
              source: {
                sourceType: "parent-freight-journal",
                sourceId: `${freightOpts.subsidiaryCompanyId}:${primaryPoNum}`,
                phase: "voucher",
              },
              lines: [
                {
                  ledgerAccountId: freightOpts.freightParentAccountId,
                  credit: freightAmtStr,
                  narration: freightNarration,
                },
                ...(drAccountId
                  ? [
                      {
                        ledgerAccountId: drAccountId,
                        debit: freightAmtStr,
                        narration: `Freight receivable - ${nums.join(", ")}`,
                      },
                    ]
                  : []),
              ],
            });
            logger.info(
              `[syncIntercoParentVoucher] Created fallback PARENT-FREIGHT journal #${newFV.id} for PO(s) ${nums.join(", ")}`
            );
            return {
              value: {
                done: true as const,
                value: { found: true, updated: true, voucherId: newFV.id, amount: freightAmtStr } satisfies Awaited<
                  Promise<SyncIntercoResult>
                >,
              },
            };
          }
        } catch (fbErr) {
          if (fbErr instanceof VoucherCorrectionError) throw fbErr;
          logger.error("[syncIntercoParentVoucher] Failed to create fallback freight journal:", { error: fbErr });
        }
        return null;
      };
      const findPrimaryVoucherResult = await findPrimaryVoucher(freightOpts.subsidiaryCompanyId);
      if (findPrimaryVoucherResult) return findPrimaryVoucherResult.value;
    }
    logger.warn(`[syncIntercoParentVoucher] No INTERCO-PARENT voucher found for PO(s): ${nums.join(", ")}`);
    return {
      done: true as const,
      value: { found: false, updated: false, amount: amountStr } satisfies Awaited<Promise<SyncIntercoResult>>,
    };
  }
  return { done: false as const, parentVoucher, nums, parentCompanyId, recoveredUnnamedLegacy };
}

type ParentVoucherLookup = {
  verifiedParentCompanyId: number | undefined;
  amountStr: string;
  poNumbers: string | string[];
  containerNumber: string | undefined;
  dbOrTx: DatabaseOrTransaction;
  verifiedSubsidiaryCompanyId: number | undefined;
  legacyPoMatch: LegacyPoJournalMatch | undefined;
  tx: DbTransaction;
  freightOpts: IntercoFreightOpts | undefined;
  hasFreight: boolean;
  freight: Decimal;
};

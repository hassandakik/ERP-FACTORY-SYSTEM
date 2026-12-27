import type { DbTransaction } from "../../../db";
import { db } from "../../../db";
import { vouchers, factoryContainers } from "@shared/schema";
import { and, eq, ilike } from "drizzle-orm";
import { retireVouchersTx } from "../../accounting/voucher-retirement/voucherRetirement";
import { replaceContainerChargesTx } from "./replaceContainerCharges";
import { toMoney } from "../../../lib/money";
import { postFactoryVoucherTx } from "../factory-voucher-posting/factoryVoucherPosting";
import type { Decimal } from "decimal.js";
import type { VoucherRetirementActor } from "../../accounting/voucher-retirement/voucherRetirementHelpers";

interface SyncContainerOtherChargesInput {
  containerId: number;
  companyId: number;
  preparedCharges: {
    companyId: number;
    containerId: number;
    description: string;
    amount: string;
    currencyCode: string;
    ledgerAccountId: number | null;
    fxRate: string | null;
  }[];
  total: Decimal;
  payableAccId: number | null;
  voucherDate: string;
  container: { containerNumber: string };
  retirementActor: VoucherRetirementActor;
}

async function retireOtherChargeVouchers(
  tx: DbTransaction,
  {
    containerId,
    companyId,
    retirementActor,
  }: { containerId: number; companyId: number; retirementActor: VoucherRetirementActor }
) {
  // Void any previously created other-charge vouchers for this container
  // and replace the charge set atomically with the newly prepared set.
  const ocPrefix = `FACTORY-OC-${containerId}-%`;
  const existingVouchers = await tx
    .select({ id: vouchers.id })
    .from(vouchers)
    .where(
      and(
        eq(vouchers.companyId, companyId),
        eq(vouchers.sourceModule, "FACTORY"),
        ilike(vouchers.voucherNumber, ocPrefix)
      )
    );
  if (existingVouchers.length > 0) {
    const voucherIds = existingVouchers.map((voucher) => voucher.id);
    // Wave 16 (A): retired (soft delete with lines, audited here), not hard-deleted.
    await retireVouchersTx(tx, {
      companyId,
      voucherIds,
      reason: "factory-container-other-charge-delete",
      actor: retirementActor,
    });
  }
}

export function syncContainerOtherCharges({
  containerId,
  companyId,
  preparedCharges,
  total,
  payableAccId,
  voucherDate,
  container,
  retirementActor,
}: SyncContainerOtherChargesInput) {
  return db.transaction(async (tx) => {
    await retireOtherChargeVouchers(tx, { containerId, companyId, retirementActor });

    const newCharges = await replaceContainerChargesTx(tx, containerId, companyId, preparedCharges);

    await tx
      .update(factoryContainers)
      .set({ otherCharges: total.toFixed(2) })
      .where(and(eq(factoryContainers.id, containerId), eq(factoryContainers.companyId, companyId)));

    for (let index = 0; index < newCharges.length; index += 1) {
      const charge = newCharges[index];
      const prepared = preparedCharges[index];
      const chargeAmt = toMoney(charge.amount);
      if (chargeAmt.lte(0) || !charge.ledgerAccountId || !prepared.fxRate || !payableAccId) continue;

      const chargeCcy = charge.currencyCode || "USD";
      // Phase 22 (C): through the engine with the charge's posting identity;
      // FACTORY-OC-{container}-{charge}- family number with the generation
      // (was Date.now()). Dr Factory Charges Payable / Cr the charge account.
      await postFactoryVoucherTx(tx, {
        companyId,
        voucherNumber: (generation) => `FACTORY-OC-${containerId}-${charge.id}-${generation}`,
        voucherDate,
        description: `${charge.description} - container ${container.containerNumber}`,
        currency: chargeCcy,
        fxRateToUsd: prepared.fxRate,
        source: { sourceType: "factory-container-other-charge", sourceId: charge.id, phase: "voucher" },
        lines: [
          {
            ledgerAccountId: payableAccId,
            debit: chargeAmt,
            narration: `${charge.description} payable - container ${container.containerNumber}`,
          },
          {
            ledgerAccountId: charge.ledgerAccountId,
            credit: chargeAmt,
            narration: `${charge.description} - container ${container.containerNumber}`,
          },
        ],
      });
    }

    return newCharges;
  });
}

import Decimal from "decimal.js";
import { and, eq, ilike, or } from "drizzle-orm";

import { factoryDaybookEntries, vouchers } from "@shared/schema";

import type { DbTransaction } from "../../../db";
import { parseMoneyInput, toMoney } from "../../../lib/money";
import { retireVouchersTx } from "../../accounting/voucher-retirement/voucherRetirement";
import type { VoucherRetirementActor } from "../../accounting/voucher-retirement/voucherRetirementHelpers";
import { postFactoryVoucherTx } from "../factory-voucher-posting/factoryVoucherPosting";
import type { OffloadAdditionalChargeRow } from "./offloadStockTx";
import type { OffloadPlan } from "./offloadTypes";
import { defined } from "@shared/defined";

/**
 * Retire the creation-time FACTORY-FREIGHT and FACTORY-OC vouchers (and drop
 * the FREIGHT daybook rows) before the offload posts its own, so freight and
 * other charges are never expensed twice. Container creation posts a stable
 * `FACTORY-FREIGHT-{id}`; the other-charges sync posts `FACTORY-OC-{id}-…`
 * while the container is PENDING.
 */
export async function retirePreOffloadVouchersTx(
  tx: DbTransaction,
  plan: OffloadPlan,
  actor: VoucherRetirementActor
): Promise<void> {
  const { companyId, containerId } = plan.request;
  const existingPreOffloadVouchers = await tx
    .select({ id: vouchers.id })
    .from(vouchers)
    .where(
      and(
        eq(vouchers.companyId, companyId),
        eq(vouchers.sourceModule, "FACTORY"),
        or(
          eq(vouchers.voucherNumber, `FACTORY-FREIGHT-${containerId}`),
          ilike(vouchers.voucherNumber, `FACTORY-FREIGHT-${containerId}-%`),
          ilike(vouchers.voucherNumber, `FACTORY-OC-${containerId}-%`)
        )
      )
    );
  if (existingPreOffloadVouchers.length > 0) {
    // Wave 16 (A): retired (soft delete with lines, audited here), not hard-deleted.
    await retireVouchersTx(tx, {
      companyId,
      voucherIds: existingPreOffloadVouchers.map((v) => v.id),
      reason: "factory-raw-stock-offload-delete",
      actor,
    });
  }
  await tx
    .delete(factoryDaybookEntries)
    .where(
      and(
        eq(factoryDaybookEntries.companyId, companyId),
        eq(factoryDaybookEntries.txType, "FREIGHT"),
        eq(factoryDaybookEntries.referenceId, containerId)
      )
    );
}

/**
 * The freight voucher: Dr Freight Expense / Cr the freight supplier, or the own
 * account that physically paid it. Legs are posted normalized (USD base in
 * debit/credit, native amount in transaction_*), with this receipt's posting
 * identity so a replay returns the voucher instead of posting it twice.
 */
export async function postOffloadFreightVoucherTx(tx: DbTransaction, plan: OffloadPlan, postingId: number) {
  const { companyId, containerId, container, body } = plan.request;
  const { effectiveFreightSupplierId } = plan.charges;
  const freightAmount = parseMoneyInput(body.freight || "0") ?? new Decimal(0);
  if (!freightAmount.greaterThan(0) || !(body.freightAccountId || effectiveFreightSupplierId)) return;
  await postFactoryVoucherTx(tx, {
    companyId,
    voucherNumber: `FACTORY-FREIGHT-${containerId}-${postingId}`,
    voucherDate: plan.receipt.offloadDate,
    description: `Freight on container ${container.containerNumber}`,
    currency: body.freightCurrencyCode || plan.receipt.currencyCode,
    fxRateToUsd: body.freightFxRate || plan.receipt.fxRateText,
    source: { sourceType: "factory-offload-freight", sourceId: `${containerId}:${postingId}`, phase: "freight" },
    lines: [
      {
        ledgerAccountId: defined(plan.costing.freightExpenseAcctId, "freight expense account"),
        debit: freightAmount,
        narration: `Freight expense - container ${container.containerNumber}`,
      },
      effectiveFreightSupplierId
        ? {
            factorySupplierId: effectiveFreightSupplierId,
            credit: freightAmount,
            narration: `Freight payable to supplier - container ${container.containerNumber}`,
          }
        : {
            ledgerAccountId: parseInt(defined(body.freightAccountId, "freight paying account")),
            credit: freightAmount,
            narration: `Freight paid via own account - container ${container.containerNumber}`,
          },
    ],
  });
}

/** The other-charges voucher: Dr OC Expense / Cr the supplier or own account. */
export async function postOffloadOtherChargesVoucherTx(tx: DbTransaction, plan: OffloadPlan, postingId: number) {
  const { companyId, containerId, container, body } = plan.request;
  const otherChargesAmount = parseMoneyInput(body.otherCharges || "0") ?? new Decimal(0);
  if (!otherChargesAmount.greaterThan(0) || !(body.otherChargesAccountId || body.otherChargesSupplierId)) return;
  await postFactoryVoucherTx(tx, {
    companyId,
    voucherNumber: `FACTORY-OC-${containerId}-MAIN-${postingId}`,
    voucherDate: plan.receipt.offloadDate,
    description: `Other charges on container ${container.containerNumber}`,
    currency: body.otherChargesCurrencyCode || plan.receipt.currencyCode,
    fxRateToUsd: body.otherChargesFxRate || plan.receipt.fxRateText,
    source: { sourceType: "factory-offload-other-charges", sourceId: `${containerId}:${postingId}`, phase: "main" },
    lines: [
      {
        ledgerAccountId: defined(plan.costing.ocExpenseAcctId, "other charges expense account"),
        debit: otherChargesAmount,
        narration: `Other charges expense - container ${container.containerNumber}`,
      },
      body.otherChargesSupplierId
        ? {
            factorySupplierId: parseInt(body.otherChargesSupplierId),
            credit: otherChargesAmount,
            narration: `Other charges payable to supplier - container ${container.containerNumber}`,
          }
        : {
            ledgerAccountId: parseInt(defined(body.otherChargesAccountId, "other charges paying account")),
            credit: otherChargesAmount,
            narration: `Other charges paid via own account - container ${container.containerNumber}`,
          },
    ],
  });
}

/**
 * Duty is a real accounting event, not merely a daybook cost: recorded in the
 * container currency at the offload rate, credited to the chosen duty account.
 */
export async function postOffloadDutyVoucherTx(tx: DbTransaction, plan: OffloadPlan, postingId: number) {
  const { companyId, containerId, container, body } = plan.request;
  const { dutyVal } = plan.charges;
  if (!(dutyVal > 0)) return;
  await postFactoryVoucherTx(tx, {
    companyId,
    voucherNumber: `FACTORY-DUTY-${containerId}-${postingId}`,
    voucherDate: plan.receipt.offloadDate,
    description: `Duty on container ${container.containerNumber}`,
    currency: plan.receipt.currencyCode,
    fxRateToUsd: plan.receipt.fxRateText,
    source: { sourceType: "factory-offload-duty", sourceId: `${containerId}:${postingId}`, phase: "duty" },
    lines: [
      {
        ledgerAccountId: plan.costing.chargesPayableAcctId,
        debit: String(dutyVal),
        narration: `Duty incurred - container ${container.containerNumber}`,
      },
      {
        ledgerAccountId: parseInt(defined(body.dutyAccountId, "duty paying account")),
        credit: String(dutyVal),
        narration: `Duty paid or payable through account - container ${container.containerNumber}`,
      },
    ],
  });
}

/** One voucher per positive additional charge: Dr Factory Charges Payable / Cr the chosen payee. */
export async function postOffloadAdditionalChargeVouchersTx(
  tx: DbTransaction,
  plan: OffloadPlan,
  insertedCharges: OffloadAdditionalChargeRow[]
) {
  const { companyId, containerId, container } = plan.request;
  for (const inserted of insertedCharges) {
    const chargeExact = toMoney(inserted.amount);
    if (chargeExact.lessThanOrEqualTo(0)) continue;
    if (!inserted.ledgerAccountId && !inserted.supplierId) continue;
    const narration = `${inserted.description} - container ${container.containerNumber}`;
    await postFactoryVoucherTx(tx, {
      companyId,
      voucherNumber: `FACTORY-OC-${containerId}-${inserted.id}`,
      voucherDate: plan.receipt.offloadDate,
      description: narration,
      currency: inserted.currencyCode || plan.receipt.currencyCode,
      fxRateToUsd: inserted.fxRateToUsd || plan.receipt.fxRateText,
      source: { sourceType: "factory-offload-additional-charge", sourceId: inserted.id, phase: "offload" },
      lines: [
        {
          ledgerAccountId: plan.costing.chargesPayableAcctId,
          debit: chargeExact,
          narration: `${inserted.description} payable - container ${container.containerNumber}`,
        },
        inserted.ledgerAccountId
          ? { ledgerAccountId: inserted.ledgerAccountId, credit: chargeExact, narration }
          : { factorySupplierId: inserted.supplierId, credit: chargeExact, narration },
      ],
    });
  }
}

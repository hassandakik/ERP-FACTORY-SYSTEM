// Extracted from ./rawMaterialReconciliation.ts: a stage of rawMaterialReconciliation.
import { eq, and, sql, inArray } from "drizzle-orm";
import { db } from "../../../db";
import {
  factoryOffloadAdditionalCharges,
  factoryContainerCommissions,
  factoryContainerOtherCharges,
  factorySupplierPayments,
  voucherEntries,
  vouchers,
} from "@shared/schema";
import { resolveStoredFxRate } from "../currencyConversion";
import {
  type VoucherEntryCurrencyRow,
  entryNativeAmounts,
  entryStoredUsdAmounts,
  voucherEntryCurrencyColumns,
} from "../voucherEntryCurrency";
import { amountOf, times } from "./rawMaterialReconciliationHelpers";
import type { rawMaterialReconciliationStep } from "./rawMaterialReconciliationStep";
import { isSupplierPaidFreight } from "../../../routes/factory/suppliers/_supplierStatementHelpers";
import { standingOffloadCharges } from "../post-offload-charge/standingCharges";

type RawMaterialReconciliationStepResult = Awaited<ReturnType<typeof rawMaterialReconciliationStep>>;

export async function accumulateSupplierGrossAndPayments({
  rmr1,
  companyId,
}: {
  rmr1: RawMaterialReconciliationStepResult;
  companyId: number;
}) {
  const { addPayment, suppliers, unresolvedFxRows, supplierNameById } = rmr1;
  accumulatePayableContainers(rmr1);
  await accumulateAdditionalCharges(rmr1, companyId);
  await accumulateContainerCharges(rmr1, companyId);
  accumulateLegacyCharges(rmr1);
  await accumulateCommissions(rmr1, companyId);
  // Supplier payments — amountUsd is already stored at write time, so USD is
  // always resolved here regardless of the payment's native currency.
  const allSupplierPayments = await db
    .select()
    .from(factorySupplierPayments)
    .where(eq(factorySupplierPayments.companyId, companyId));
  for (const p of allSupplierPayments) {
    const cc = p.currencyCode || "USD";
    const amt = amountOf(p.amount);
    const amtUsd = amountOf(p.amountUsd);
    addPayment(p.supplierId, cc, amt, amtUsd);
  }

  // Voucher-linked supplier payments (general accounting), skipping optional
  // (informational-only) vouchers. Uses the voucher's stored exchangeRate; a
  // non-USD voucher with no exchangeRate is flagged unresolved rather than
  // assumed to be 1.
  const supplierIds = suppliers.map((s) => s.id);
  const allVoucherPayments =
    supplierIds.length > 0
      ? await db
          .select({
            id: voucherEntries.id,
            ...voucherEntryCurrencyColumns,
            supplierId: voucherEntries.factorySupplierId,
            exchangeRate: vouchers.exchangeRate,
            optional: vouchers.optional,
            voucherNumber: vouchers.voucherNumber,
          })
          .from(voucherEntries)
          .innerJoin(vouchers, eq(voucherEntries.voucherId, vouchers.id))
          .where(
            and(
              inArray(voucherEntries.factorySupplierId, supplierIds),
              sql`${voucherEntries.debitAmount}::numeric > 0`,
              sql`${vouchers.voucherNumber} NOT LIKE 'FACTORY-PAY-%'`
            )
          )
      : [];
  for (const p of allVoucherPayments) {
    if (p.optional || !p.supplierId) continue;
    const payment = readVoucherPayment(p);
    if (!payment) continue;
    const { cc, amt, usd, resolved } = payment;
    addPayment(p.supplierId, cc, amt, usd);
    if (!resolved) {
      unresolvedFxRows.push({
        supplierId: p.supplierId,
        supplierName: supplierNameById.get(p.supplierId) || "Unknown Supplier",
        currencyCode: cc,
        source: "voucher_payment",
        rowId: p.id,
        nativeAmount: amt,
      });
    }
  }
}

type VoucherPayment = VoucherEntryCurrencyRow & {
  exchangeRate: string | null;
};

function readVoucherPayment(p: VoucherPayment) {
  // A normalized entry carries its native amount and USD base; only a
  // legacy entry is converted from the voucher's stored rate.
  const native = entryNativeAmounts(p);
  const cc = native.currency;
  const amt = amountOf(native.debit.toFixed());
  if (!amt) return null;
  const stored = entryStoredUsdAmounts(p);
  const rate = p.exchangeRate != null ? amountOf(p.exchangeRate) : cc === "USD" ? 1 : null;
  const resolved = stored !== null || cc === "USD" || (rate !== null && rate > 0);
  const usd = stored ? amountOf(stored.debit.toFixed()) : resolved ? times(amt, rate ?? 1) : null;

  return { cc, amt, usd, resolved };
}

type GrossSource = "container" | "offload_charge" | "container_other_charge" | "commission";
type StoredRate = { fxRateToUsd?: string | number | null; fxRateConfirmed?: boolean };

function recordGross(
  state: RawMaterialReconciliationStepResult,
  {
    supplierId,
    cc,
    amt,
    source,
    rowId,
  }: { supplierId: number; cc: string; amt: number; source: GrossSource; rowId: number },
  rate: StoredRate | undefined
) {
  const { fxRate, looksSet } = resolveStoredFxRate(cc, rate?.fxRateToUsd, rate?.fxRateConfirmed);
  state.addGross(supplierId, cc, amt, cc === "USD" ? amt : looksSet ? times(amt, fxRate) : null);
  if (cc !== "USD" && !looksSet) {
    state.unresolvedFxRows.push({
      supplierId,
      supplierName: state.supplierNameById.get(supplierId) || "Unknown Supplier",
      currencyCode: cc,
      source,
      rowId,
      nativeAmount: amt,
    });
  }
}

function payableStatus(status: unknown, statuses: RawMaterialReconciliationStepResult["PAYABLE_CONTAINER_STATUSES"]) {
  return statuses.has(String(status || "").toUpperCase());
}

function accumulatePayableContainers(state: RawMaterialReconciliationStepResult) {
  const { allContainersById, PAYABLE_CONTAINER_STATUSES } = state;
  for (const c of allContainersById.values()) {
    if (!c.supplierId) continue;
    if (c.deletedAt) continue;
    if (!payableStatus(c.status, PAYABLE_CONTAINER_STATUSES)) continue;
    const cc = c.currencyCode || "USD";
    const amt = times(amountOf(c.actualReceivedKg || c.totalKg), amountOf(c.ratePerKg));

    if (amt) recordGross(state, { supplierId: c.supplierId, cc, amt, source: "container", rowId: c.id }, c);
    // Freight the factory paid itself is not owed to the supplier.
    const freight = isSupplierPaidFreight(c) ? amountOf(c.freight) : 0;
    if (freight)
      recordGross(
        state,
        { supplierId: c.supplierId, cc: c.freightCurrencyCode || cc, amt: freight, source: "container", rowId: c.id },
        c
      );
  }
}

async function accumulateAdditionalCharges(state: RawMaterialReconciliationStepResult, companyId: number) {
  const { allContainersById } = state;
  // Offload additional charges assigned directly to a supplier.
  const allOffloadCharges = await db
    .select()
    .from(factoryOffloadAdditionalCharges)
    .where(standingOffloadCharges(companyId));
  for (const oc of allOffloadCharges) {
    const supplierId = oc.supplierId ?? allContainersById.get(oc.containerId)?.supplierId ?? null;
    if (!supplierId) continue;
    const cc = oc.currencyCode || "USD";
    const amt = amountOf(oc.amount);
    if (!amt) continue;

    recordGross(state, { supplierId, cc, amt, source: "offload_charge", rowId: oc.id }, oc);
  }
}

async function accumulateContainerCharges(state: RawMaterialReconciliationStepResult, companyId: number) {
  const { allContainersById } = state;
  // Container-level other-charges table (multi-row) and the legacy single
  // other-charges column, both scoped to whichever supplier they're assigned to.
  const allContainerOtherCharges = await db
    .select()
    .from(factoryContainerOtherCharges)
    .where(eq(factoryContainerOtherCharges.companyId, companyId));
  for (const oc of allContainerOtherCharges) {
    const container = allContainersById.get(oc.containerId);
    const supplierId = container?.supplierId ?? null;
    if (!supplierId) continue;
    const cc = oc.currencyCode || container?.currencyCode || "USD";
    const amt = amountOf(oc.amount);
    if (!amt) continue;
    // This table has no FX fields of its own — reuse the container's, since the
    // charge's currency defaults to the container's currency when unset.

    recordGross(state, { supplierId, cc, amt, source: "container_other_charge", rowId: oc.id }, container);
  }
}

function accumulateLegacyCharges(state: RawMaterialReconciliationStepResult) {
  const { allContainersById } = state;
  for (const c of allContainersById.values()) {
    const chargeSupplierId = c.otherChargesSupplierId;
    if (!chargeSupplierId) continue;
    const amt = amountOf(c.otherCharges);
    if (!amt) continue;
    const cc = c.otherChargesCurrencyCode || "USD";

    recordGross(state, { supplierId: chargeSupplierId, cc, amt, source: "container_other_charge", rowId: c.id }, c);
  }
}

async function accumulateCommissions(state: RawMaterialReconciliationStepResult, companyId: number) {
  const { allContainersById } = state;
  // Commissions — same supplier-recipient rule as the container loop above:
  // owed to whichever supplier is the actual commission recipient.
  const allCommissions = await db
    .select()
    .from(factoryContainerCommissions)
    .where(eq(factoryContainerCommissions.companyId, companyId));
  for (const cm of allCommissions) {
    const container = allContainersById.get(cm.containerId);
    // NOTE — behaviour preserved verbatim: factoryContainerCommissions has no
    // commissionSupplierId column, so this read resolves to undefined and the
    // recipient is always the container's supplier. Reading the container's
    // commissionSupplierId instead would move commission balances and needs
    // its own reviewed change.
    const recipientId =
      (cm as { commissionSupplierId?: number | null }).commissionSupplierId ?? container?.supplierId ?? null;
    if (!recipientId) continue;
    const cc = cm.currencyCode || "USD";
    const amt = amountOf(cm.commissionTotal);
    if (!amt) continue;

    recordGross(state, { supplierId: recipientId, cc, amt, source: "commission", rowId: cm.id }, cm);
  }
}

import { utcToday } from "../../lib/dateUtils";
import { planReverseDetailed, inventoryBalance } from "./containerOffloadReversalPlan";

import { requirePresent } from "../../lib/requirePresent";
import { and, eq, inArray, isNull } from "drizzle-orm";

import { toMoney } from "../../lib/money";
import { writeAuditEvent } from "../audit/auditService";
import { executeContainerOffloadLifecycleTx } from "../containers/offload-lifecycle/execute";
import { prepareContainerOffloadLifecycle } from "../containers/offload-lifecycle/prepareContainerOffloadLifecycle";
import { reverseContainerOffloadLifecycleTx } from "../containers/offload-lifecycle/reverseContainerOffloadLifecycleTx";
import { planContainerOffloadChargeJournals, plannedLandedValues } from "./containerOffloadChargePlan";
import {
  asTransaction,
  assertStockReadback,
  authorizeMutation,
  blockedCode,
  canonicalInput,
  revision,
  sameEffect,
  type ConnectorActor,
  type OffloadRequest,
  type OffloadReverseRequest,
  type StockEffect,
} from "./containerOffloadBindingSupport";
import {
  companies,
  containerOffloads,
  glInventoryCutovers,
  ledgerAccounts,
  stockItems,
  voucherEntries,
  vouchers,
} from "@shared/schema";

async function planOffloadDetailed(context: unknown, companyId: number, request: OffloadRequest, lock = false) {
  if (request.businessDate !== utcToday() || request.currency !== "USD") {
    return { status: "blocked" as const, code: "invalid_period" as const };
  }
  const tx = asTransaction(context);
  const preparation = await prepareOffload(tx, companyId, request);
  if (preparation.status === "blocked") return preparation;
  const { prepared } = preparation;
  const chargeJournals = await planContainerOffloadChargeJournals(tx, prepared, request);
  if (!chargeJournals) return { status: "blocked" as const, code: "invalid_account" as const };
  const landedValues = plannedLandedValues(prepared);
  const ledger = await offloadAccounts(tx, companyId, request);
  if (ledger.status === "blocked") return ledger;
  const { accounts } = ledger;
  const impact = await offloadStockImpact(tx, companyId, request, lock, { prepared, landedValues });
  if (impact.status === "blocked") return impact;
  const { stock, receivedValue, purchaseValue } = impact;
  const voucherKey = `STOCK-IN-PENDING-${request.containerId}`;
  const journals = [
    {
      voucherKey,
      accountId: requirePresent(accounts.get("INVENTORY")),
      side: "debit" as const,
      amount: receivedValue.toFixed(2),
    },
    {
      voucherKey,
      accountId: requirePresent(accounts.get("PURCHASES")),
      side: "credit" as const,
      amount: purchaseValue.toFixed(2),
    },
    ...chargeJournals
      .filter((entry) => entry.side === "debit")
      .map((entry) => ({ ...entry, voucherKey, side: "credit" as const })),
    ...chargeJournals,
  ];
  const sourceRevision = revision({ companyId, request, stock, journals });
  return {
    status: "ready" as const,
    canonical: canonicalInput(companyId, request),
    effect: {
      companyId,
      revision: revision({ sourceRevision, kind: "container-offload" }),
      sourceRevision,
      stock,
      originalStock: [],
      journals,
      retirements: [],
      originalRetirements: [],
    },
  };
}

async function planOffload(context: unknown, companyId: number, request: OffloadRequest) {
  const planned = await planOffloadDetailed(context, companyId, request);
  return planned.status === "ready" ? { status: planned.status, effect: planned.effect } : planned;
}

async function planReverse(context: unknown, companyId: number, request: OffloadReverseRequest) {
  const planned = await planReverseDetailed(context, companyId, request);
  return planned.status === "ready" ? { status: planned.status, effect: planned.effect } : planned;
}

export function createHmdContainerOffloadBindings(input: { erpCommit: string }) {
  if (!/^[a-f0-9]{40}$/.test(input.erpCommit)) throw new Error("Invalid HMD ERP revision");
  const review = input.erpCommit.slice(0, 12);
  return [containerOffloadBinding(review), offloadReverseBinding(review)];
}

async function prepareOffload(tx: ReturnType<typeof asTransaction>, companyId: number, request: OffloadRequest) {
  const [company] = await tx
    .select({ companyType: companies.companyType, baseCurrency: companies.baseCurrency })
    .from(companies)
    .where(eq(companies.id, companyId))
    .limit(1);
  if (!company || company.companyType === "supplier_partner" || company.baseCurrency !== "USD") {
    return { status: "blocked" as const, code: "unsupported_workflow" as const };
  }
  let prepared: Awaited<ReturnType<typeof prepareContainerOffloadLifecycle>>;
  try {
    prepared = await prepareContainerOffloadLifecycle(tx, canonicalInput(companyId, request));
  } catch (error) {
    return { status: "blocked" as const, code: blockedCode(error) };
  }
  if (
    prepared.replacing ||
    prepared.existingOffload ||
    prepared.requestsCorrection ||
    !toMoney(prepared.container.chargesTotal).isZero() ||
    prepared.entries.length === 0
  ) {
    return { status: "blocked" as const, code: "already_posted" as const };
  }
  return { status: "ready" as const, prepared };
}

async function offloadAccounts(tx: ReturnType<typeof asTransaction>, companyId: number, request: OffloadRequest) {
  const [cutover] = await tx
    .select({ effectiveFrom: glInventoryCutovers.effectiveFrom, status: glInventoryCutovers.status })
    .from(glInventoryCutovers)
    .where(eq(glInventoryCutovers.companyId, companyId))
    .limit(1);
  if (!cutover || cutover.status !== "ACTIVE" || cutover.effectiveFrom > request.businessDate) {
    return { status: "blocked" as const, code: "invalid_period" as const };
  }
  const accountRows = await tx
    .select({ id: ledgerAccounts.id, code: ledgerAccounts.code })
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.companyId, companyId),
        inArray(ledgerAccounts.code, ["INVENTORY", "PURCHASES"]),
        eq(ledgerAccounts.active, true),
        isNull(ledgerAccounts.deletedAt)
      )
    );
  const accounts = new Map(accountRows.map((row) => [row.code, row.id]));
  if (!accounts.get("INVENTORY") || !accounts.get("PURCHASES")) {
    return { status: "blocked" as const, code: "invalid_account" as const };
  }

  return { status: "ready" as const, accounts };
}

async function offloadStockImpact(
  tx: ReturnType<typeof asTransaction>,
  companyId: number,
  request: OffloadRequest,
  lock: boolean,
  inputs: {
    prepared: Awaited<ReturnType<typeof prepareContainerOffloadLifecycle>>;
    landedValues: ReturnType<typeof plannedLandedValues>;
  }
) {
  const { prepared, landedValues } = inputs;
  const stock: StockEffect[] = [];
  let receivedValue = toMoney(0);
  let purchaseValue = toMoney(0);
  for (const [stockItemId, item] of prepared.entries) {
    if (!item.totalQuantity.isPositive() || !item.weightedRateSum.isPositive()) {
      return { status: "blocked" as const, code: "unsupported_workflow" as const };
    }
    const [owned] = await tx
      .select({ id: stockItems.id })
      .from(stockItems)
      .where(and(eq(stockItems.id, stockItemId), eq(stockItems.companyId, companyId), isNull(stockItems.deletedAt)))
      .limit(1);
    if (!owned) return { status: "blocked" as const, code: "invalid_item" as const };
    const before = await inventoryBalance(tx, companyId, request.locationId, stockItemId, lock);
    if (before.quantity.isNegative() || before.value.isNegative()) {
      return { status: "blocked" as const, code: "unsupported_workflow" as const };
    }
    const lineValue = toMoney(landedValues.get(stockItemId) ?? "0");
    receivedValue = receivedValue.plus(lineValue);
    purchaseValue = purchaseValue.plus(item.weightedRateSum);
    stock.push({
      stockItemId,
      locationId: request.locationId,
      beforeQuantity: before.quantity.toFixed(3),
      afterQuantity: before.quantity.plus(item.totalQuantity).toFixed(3),
      beforeValue: before.value.toFixed(2),
      afterValue: before.value.plus(lineValue).toFixed(2),
    });
  }
  stock.sort((left, right) => left.stockItemId - right.stockItemId);
  return { status: "ready" as const, stock, receivedValue, purchaseValue };
}

async function verifyOffloadPost(
  tx: ReturnType<typeof asTransaction>,
  companyId: number,
  plan: { request: OffloadRequest },
  locked: Extract<Awaited<ReturnType<typeof planOffloadDetailed>>, { status: "ready" }>,
  offloadId: number
) {
  const expectedVoucherKeys = [...new Set(locked.effect.journals.map((entry) => entry.voucherKey))];
  const stockVoucherNumber = `STOCK-IN-${plan.request.containerId}-${offloadId}`;
  const actualVoucherKeys = expectedVoucherKeys.map((key) =>
    key === `STOCK-IN-PENDING-${plan.request.containerId}` ? stockVoucherNumber : key
  );
  const actualEntries = await tx
    .select({
      voucherKey: vouchers.voucherNumber,
      accountId: voucherEntries.ledgerAccountId,
      debit: voucherEntries.debitAmount,
      credit: voucherEntries.creditAmount,
    })
    .from(voucherEntries)
    .innerJoin(vouchers, eq(vouchers.id, voucherEntries.voucherId))
    .where(
      and(
        eq(vouchers.companyId, companyId),
        inArray(vouchers.voucherNumber, actualVoucherKeys),
        isNull(vouchers.deletedAt)
      )
    );
  const actual = actualEntries
    .map((entry) => ({
      voucherKey:
        entry.voucherKey === stockVoucherNumber ? `STOCK-IN-PENDING-${plan.request.containerId}` : entry.voucherKey,
      accountId: Number(entry.accountId),
      side: toMoney(entry.debit).greaterThan(0) ? "debit" : "credit",
      amount: toMoney(entry.debit).plus(toMoney(entry.credit)).toFixed(2),
    }))
    .sort((left, right) => left.voucherKey.localeCompare(right.voucherKey) || left.accountId - right.accountId);
  const expected = [...locked.effect.journals].sort(
    (left, right) => left.voucherKey.localeCompare(right.voucherKey) || left.accountId - right.accountId
  );
  if (!sameEffect(actual, expected)) {
    throw new Error("HMD container offload journal read-back mismatch");
  }
}

function offloadReverseBinding(review: string) {
  return Object.freeze({
    key: "offload_reverse",
    reviewId: `erp-container-offload-reverse-${review}`,
    authorize: (context: unknown, actor: ConnectorActor, companyId: number) =>
      authorizeMutation(context, actor, companyId),
    plan: (context: unknown, _actor: ConnectorActor, companyId: number, request: OffloadReverseRequest) =>
      planReverse(context, companyId, request),
    async applyTx(
      context: unknown,
      actor: ConnectorActor,
      companyId: number,
      plan: {
        request: OffloadReverseRequest;
        effect: { stock: StockEffect[]; retirements: Array<{ voucherId: number }> };
      },
      idempotencyKey: string
    ) {
      if (!(await authorizeMutation(context, actor, companyId))) throw new Error("HMD access revoked");
      const locked = await planReverseDetailed(context, companyId, plan.request, true);
      if (locked.status !== "ready" || !sameEffect(locked.effect, plan.effect))
        throw new Error("HMD approved plan changed");
      const tx = asTransaction(context);
      await reverseContainerOffloadLifecycleTx(tx, {
        companyId,
        containerId: plan.request.containerId,
        offloadId: plan.request.offloadId,
        businessDate: plan.request.businessDate,
        actor: { userId: actor.employeeId, username: "hmd-connector" },
      });
      await assertStockReadback(tx, companyId, locked.effect.stock);
      const [remaining] = await tx
        .select({ id: containerOffloads.id })
        .from(containerOffloads)
        .where(eq(containerOffloads.id, plan.request.offloadId))
        .limit(1);
      if (remaining) throw new Error("HMD container offload reversal did not retire its receipt");
      const retired = await tx
        .select({ id: vouchers.id, deletedAt: vouchers.deletedAt })
        .from(vouchers)
        .where(
          inArray(
            vouchers.id,
            locked.effect.retirements.map((retirement) => retirement.voucherId)
          )
        );
      if (retired.length !== locked.effect.retirements.length || retired.some((voucher) => !voucher.deletedAt)) {
        throw new Error("HMD container offload journal retirement read-back mismatch");
      }
      await writeAuditEvent(
        {
          userId: actor.employeeId,
          username: "hmd-connector",
          companyId,
          action: "reverse",
          tableName: "hmd_container_offload_reversal",
          recordId: plan.request.offloadId,
          recordIdentifier: idempotencyKey,
          reason: plan.request.reason,
          changes: { approvedEffect: { new: plan.effect } },
        },
        tx
      );
      return { receiptId: `container-offload-reversal-${plan.request.offloadId}` };
    },
  });
}

function containerOffloadBinding(review: string) {
  return Object.freeze({
    key: "container_offload",
    reviewId: `erp-container-offload-${review}`,
    authorize: (context: unknown, actor: ConnectorActor, companyId: number) =>
      authorizeMutation(context, actor, companyId),
    plan: (context: unknown, _actor: ConnectorActor, companyId: number, request: OffloadRequest) =>
      planOffload(context, companyId, request),
    async applyTx(
      context: unknown,
      actor: ConnectorActor,
      companyId: number,
      plan: { request: OffloadRequest; effect: { stock: StockEffect[]; journals: unknown[] } },
      idempotencyKey: string
    ) {
      if (!(await authorizeMutation(context, actor, companyId))) throw new Error("HMD access revoked");
      const locked = await planOffloadDetailed(context, companyId, plan.request, true);
      if (locked.status !== "ready" || !sameEffect(locked.effect, plan.effect))
        throw new Error("HMD approved plan changed");
      const tx = asTransaction(context);
      const result = await executeContainerOffloadLifecycleTx(tx, locked.canonical);
      if (result.replacedExistingOffload) throw new Error("HMD offload unexpectedly replaced an existing receipt");
      await assertStockReadback(tx, companyId, locked.effect.stock);
      await verifyOffloadPost(tx, companyId, plan, locked, result.offload.id);
      await writeAuditEvent(
        {
          userId: actor.employeeId,
          username: "hmd-connector",
          companyId,
          action: "offload",
          tableName: "hmd_container_offload",
          recordId: result.offload.id,
          recordIdentifier: idempotencyKey,
          reason: plan.request.reason,
          changes: { approvedEffect: { new: plan.effect } },
        },
        tx
      );
      return { receiptId: `container-offload-${result.offload.id}` };
    },
  });
}

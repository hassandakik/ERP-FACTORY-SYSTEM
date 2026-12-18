import { requirePresent } from "../../lib/requirePresent";
import Decimal from "decimal.js";
import { and, eq, inArray, isNull, like, or } from "drizzle-orm";

import { toMoney } from "../../lib/money";
import { writeAuditEvent } from "../audit/auditService";
import { executeContainerOffloadLifecycleTx } from "../containers/offload-lifecycle/execute";
import { assertNoLinkedSupplierReturnsTx } from "../containers/offload-lifecycle/assertNoLinkedSupplierReturnsTx";
import { assertPropertiesLocalReceivingTx } from "../containers/offload-lifecycle/assertPropertiesLocalReceivingTx";
import { prepareContainerOffloadLifecycle } from "../containers/offload-lifecycle/prepareContainerOffloadLifecycle";
import { reverseContainerOffloadLifecycleTx } from "../containers/offload-lifecycle/reverseContainerOffloadLifecycleTx";
import { planContainerOffloadChargeJournals, plannedLandedValues } from "./containerOffloadChargePlan";
import {
  asTransaction,
  assertStockReadback,
  authorizeMutation,
  balance,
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
  containerOffloadItems,
  containerOffloads,
  containers,
  glInventoryCutovers,
  inventory,
  ledgerAccounts,
  stockItems,
  voucherEntries,
  vouchers,
} from "@shared/schema";

async function planOffloadDetailed(context: unknown, companyId: number, request: OffloadRequest, lock = false) {
  if (request.businessDate !== new Date().toISOString().slice(0, 10) || request.currency !== "USD") {
    return { status: "blocked" as const, code: "invalid_period" as const };
  }
  const tx = asTransaction(context);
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
  const chargeJournals = await planContainerOffloadChargeJournals(tx, prepared, request);
  if (!chargeJournals) return { status: "blocked" as const, code: "invalid_account" as const };
  const landedValues = plannedLandedValues(prepared);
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
    let inventoryQuery = tx
      .select({ quantity: inventory.quantity, totalValue: inventory.totalValue })
      .from(inventory)
      .where(
        and(
          eq(inventory.companyId, companyId),
          eq(inventory.locationId, request.locationId),
          eq(inventory.stockItemId, stockItemId)
        )
      )
      .limit(1);
    if (lock) inventoryQuery = inventoryQuery.for("update") as typeof inventoryQuery;
    const before = balance((await inventoryQuery)[0]);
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

async function planReverseDetailed(context: unknown, companyId: number, request: OffloadReverseRequest, lock = false) {
  if (request.businessDate !== new Date().toISOString().slice(0, 10)) {
    return { status: "blocked" as const, code: "invalid_period" as const };
  }
  const tx = asTransaction(context);
  let containerQuery = tx
    .select()
    .from(containers)
    .where(and(eq(containers.id, request.containerId), eq(containers.companyId, companyId)))
    .limit(1);
  if (lock) containerQuery = containerQuery.for("update") as typeof containerQuery;
  const [container] = await containerQuery;
  if (!container || container.status !== "OFFLOADED" || container.offloadDate !== request.businessDate) {
    return { status: "blocked" as const, code: "invalid_state" as const };
  }
  let offloadQuery = tx
    .select()
    .from(containerOffloads)
    .where(and(eq(containerOffloads.id, request.offloadId), eq(containerOffloads.containerId, request.containerId)))
    .limit(1);
  if (lock) offloadQuery = offloadQuery.for("update") as typeof offloadQuery;
  const [offload] = await offloadQuery;
  if (!offload || offload.optional) {
    return { status: "blocked" as const, code: "unsupported_workflow" as const };
  }
  const policy = await assertPropertiesLocalReceivingTx(tx, companyId, request.containerId);
  if (policy.enrolled) return { status: "blocked" as const, code: "unsupported_workflow" as const };
  await assertNoLinkedSupplierReturnsTx(tx, companyId, offload.id);
  let itemQuery = tx.select().from(containerOffloadItems).where(eq(containerOffloadItems.offloadId, offload.id));
  if (lock) itemQuery = itemQuery.for("update") as typeof itemQuery;
  const items = (await itemQuery).sort((left, right) => left.stockItemId - right.stockItemId);
  if (!items.length || new Set(items.map((item) => item.stockItemId)).size !== items.length) {
    return { status: "blocked" as const, code: "unverified_valuation" as const };
  }
  const stock: StockEffect[] = [];
  const originalStock: Array<{ stockItemId: number; locationId: number; quantityDelta: string; valueDelta: string }> =
    [];
  for (const item of items) {
    if (item.valueMoved === null) return { status: "blocked" as const, code: "unverified_valuation" as const };
    let currentQuery = tx
      .select({ quantity: inventory.quantity, totalValue: inventory.totalValue })
      .from(inventory)
      .where(
        and(
          eq(inventory.companyId, companyId),
          eq(inventory.locationId, offload.locationId),
          eq(inventory.stockItemId, item.stockItemId)
        )
      )
      .limit(1);
    if (lock) currentQuery = currentQuery.for("update") as typeof currentQuery;
    const current = balance((await currentQuery)[0]);
    const itemQuantity = new Decimal(item.quantity);
    const itemValue = toMoney(item.valueMoved);
    if (
      !itemQuantity.isPositive() ||
      itemValue.isNegative() ||
      current.quantity.lessThan(itemQuantity) ||
      current.value.lessThan(itemValue)
    ) {
      return { status: "blocked" as const, code: "dependent_movements" as const };
    }
    stock.push({
      stockItemId: item.stockItemId,
      locationId: offload.locationId,
      beforeQuantity: current.quantity.toFixed(3),
      afterQuantity: current.quantity.minus(itemQuantity).toFixed(3),
      beforeValue: current.value.toFixed(2),
      afterValue: current.value.minus(itemValue).toFixed(2),
    });
    originalStock.push({
      stockItemId: item.stockItemId,
      locationId: offload.locationId,
      quantityDelta: itemQuantity.toFixed(3),
      valueDelta: itemValue.toFixed(2),
    });
  }
  const voucherNumber = `STOCK-IN-${request.containerId}-${request.offloadId}`;
  const [journal] = await tx
    .select({ id: vouchers.id, voucherNumber: vouchers.voucherNumber, voucherDate: vouchers.voucherDate })
    .from(vouchers)
    .where(
      and(eq(vouchers.companyId, companyId), eq(vouchers.voucherNumber, voucherNumber), isNull(vouchers.deletedAt))
    )
    .limit(1);
  if (!journal) return { status: "blocked" as const, code: "unverified_valuation" as const };
  const entries = await tx
    .select({
      accountId: voucherEntries.ledgerAccountId,
      debit: voucherEntries.debitAmount,
      credit: voucherEntries.creditAmount,
    })
    .from(voucherEntries)
    .where(eq(voucherEntries.voucherId, journal.id));
  const debit = entries.reduce((sum, entry) => sum.plus(toMoney(entry.debit)), toMoney(0));
  const credit = entries.reduce((sum, entry) => sum.plus(toMoney(entry.credit)), toMoney(0));
  if (entries.length < 2 || !debit.isPositive() || !debit.equals(credit)) {
    return { status: "blocked" as const, code: "unverified_valuation" as const };
  }
  const chargeVoucherNumbers = [
    `DUTY-${container.containerNumber}-${container.id}`,
    `OFFICE-${container.containerNumber}-${container.id}`,
    `TRANS-${container.containerNumber}-${container.id}`,
    `XFER-${container.containerNumber}-${container.id}`,
  ];
  const chargeVouchers = await tx
    .select({ id: vouchers.id, voucherNumber: vouchers.voucherNumber, voucherDate: vouchers.voucherDate })
    .from(vouchers)
    .where(
      and(
        eq(vouchers.companyId, companyId),
        isNull(vouchers.deletedAt),
        or(
          inArray(vouchers.voucherNumber, chargeVoucherNumbers),
          like(vouchers.voucherNumber, `CHG-${container.containerNumber}-${container.id}-%`)
        )
      )
    );
  const chargeEntries = chargeVouchers.length
    ? await tx
        .select({
          voucherId: voucherEntries.voucherId,
          accountId: voucherEntries.ledgerAccountId,
          debit: voucherEntries.debitAmount,
          credit: voucherEntries.creditAmount,
        })
        .from(voucherEntries)
        .where(
          inArray(
            voucherEntries.voucherId,
            chargeVouchers.map((voucher) => voucher.id)
          )
        )
    : [];
  const chargeDebit = chargeEntries.reduce((sum, entry) => sum.plus(toMoney(entry.debit)), toMoney(0));
  const chargeCredit = chargeEntries.reduce((sum, entry) => sum.plus(toMoney(entry.credit)), toMoney(0));
  if (
    (!toMoney(offload.totalCharges).isZero() && chargeVouchers.length === 0) ||
    !chargeDebit.equals(chargeCredit) ||
    !chargeDebit.equals(toMoney(offload.totalCharges)) ||
    chargeVouchers.some((voucher) => chargeEntries.filter((entry) => entry.voucherId === voucher.id).length < 2)
  ) {
    return { status: "blocked" as const, code: "unverified_valuation" as const };
  }
  const retirements = [
    { voucherId: journal.id, revision: revision({ journal, entries }) },
    ...chargeVouchers.map((voucher) => ({
      voucherId: voucher.id,
      revision: revision({
        voucher,
        entries: chargeEntries.filter((entry) => entry.voucherId === voucher.id),
      }),
    })),
  ].sort((left, right) => left.voucherId - right.voucherId);
  const sourceRevision = revision({ companyId, request, stock, originalStock, retirements });
  return {
    status: "ready" as const,
    effect: {
      companyId,
      revision: revision({ sourceRevision, kind: "container-offload-reverse" }),
      sourceRevision,
      stock,
      originalStock,
      journals: [],
      retirements,
      originalRetirements: retirements,
    },
  };
}

async function planReverse(context: unknown, companyId: number, request: OffloadReverseRequest) {
  const planned = await planReverseDetailed(context, companyId, request);
  return planned.status === "ready" ? { status: planned.status, effect: planned.effect } : planned;
}

export function createHmdContainerOffloadBindings(input: { erpCommit: string }) {
  if (!/^[a-f0-9]{40}$/.test(input.erpCommit)) throw new Error("Invalid HMD ERP revision");
  return [
    Object.freeze({
      key: "container_offload",
      reviewId: `erp-container-offload-${input.erpCommit.slice(0, 12)}`,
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
        const expectedVoucherKeys = [...new Set(locked.effect.journals.map((entry) => entry.voucherKey))];
        const stockVoucherNumber = `STOCK-IN-${plan.request.containerId}-${result.offload.id}`;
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
              entry.voucherKey === stockVoucherNumber
                ? `STOCK-IN-PENDING-${plan.request.containerId}`
                : entry.voucherKey,
            accountId: Number(entry.accountId),
            side: toMoney(entry.debit).greaterThan(0) ? "debit" : "credit",
            amount: toMoney(entry.debit).plus(toMoney(entry.credit)).toFixed(2),
          }))
          .sort((left, right) => left.voucherKey.localeCompare(right.voucherKey) || left.accountId - right.accountId);
        const expected = [...locked.effect.journals].sort(
          (left, right) => left.voucherKey.localeCompare(right.voucherKey) || left.accountId - right.accountId
        );
        if (!sameEffect(actual, expected)) {
          throw new Error(
            `HMD container offload journal read-back mismatch: ${JSON.stringify({ actualEntries, actual, expected })}`
          );
        }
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
    }),
    Object.freeze({
      key: "offload_reverse",
      reviewId: `erp-container-offload-reverse-${input.erpCommit.slice(0, 12)}`,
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
    }),
  ];
}

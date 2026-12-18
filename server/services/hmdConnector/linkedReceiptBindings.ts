import { requirePresent } from "../../lib/requirePresent";
import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { connectorTransaction } from "./connectorTransaction";
import type { PoolClient } from "pg";

import {
  companies,
  intercompanyAuditEvents,
  intercompanyDestinationReceiptItems,
  intercompanyDestinationReceipts,
  intercompanyReceiptLocalChargeVouchers,
  intercompanyTrades,
  inventory,
  ledgerAccounts,
  userCompanyRoles,
  users,
  vouchers,
  voucherEntries,
} from "@shared/schema";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { LINKED_LOCAL_CHARGE_CREDIT_TYPES } from "@shared/linkedLocalChargeAccounts";
import type { DbTransaction } from "../../db";
import {
  applyLinkedTradeReceiptTx,
  exactDestinationReceiptPlan,
  receiptFingerprint,
  type ReceiveIntercompanyTradeInput,
} from "../intercompany/receipt";
import { planLinkedTradeReceipt } from "../intercompany/planLinkedTradeReceipt";
import { normalizeLinkedLocalCharges } from "../intercompany/receipt/linkedReceiptLocalCharges";
import { loadTradeTx, type EditIdentity } from "../intercompany/tradeSync";
import type {
  BlockedLinkedReceiptPlan,
  LinkedReceiptApprovalPlan,
  LinkedReceiptRequest,
  LinkedReceiptServices,
  ReadyLinkedReceiptPlan,
} from "hmd-system-connector/inventory";

type ConnectorActor = { employeeId: string };

function tx(context: unknown): DbTransaction {
  if (!context || typeof (context as PoolClient).query !== "function") throw new Error("HMD transaction required");
  return connectorTransaction(context as PoolClient);
}

function privileged(role: string): boolean {
  return hasRolePermission(role, "company.owner_or_developer") || hasRolePermission(role, "company.admin");
}

function stable(child: unknown): unknown {
  if (Array.isArray(child)) return child.map(stable);
  if (child && typeof child === "object")
    return Object.fromEntries(
      Object.entries(child as Record<string, unknown>)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, stable(item)])
    );
  return child;
}

function revision(value: unknown): string {
  return `hmd-linked-receipt-${createHash("sha256")
    .update(JSON.stringify(stable(value)))
    .digest("hex")}`;
}

async function identityTx(
  database: DbTransaction,
  actor: ConnectorActor,
  companyId: number,
  tradeId: number
): Promise<EditIdentity | null> {
  if (
    !actor?.employeeId ||
    !Number.isSafeInteger(companyId) ||
    companyId < 1 ||
    !Number.isSafeInteger(tradeId) ||
    tradeId < 1
  )
    return null;
  const [trade] = await database
    .select()
    .from(intercompanyTrades)
    .where(eq(intercompanyTrades.id, tradeId))
    .for("share");
  if (
    !trade ||
    trade.state !== "active" ||
    trade.sourceCompanyId !== companyId ||
    trade.sourceCompanyId === trade.destinationCompanyId
  )
    return null;
  const pair = await database
    .select({ id: companies.id, type: companies.companyType, active: companies.active })
    .from(companies)
    .where(inArray(companies.id, [trade.sourceCompanyId, trade.destinationCompanyId]))
    .for("share");
  const source = pair.find((row) => row.id === trade.sourceCompanyId),
    destination = pair.find((row) => row.id === trade.destinationCompanyId);
  if (!source?.active || source.type !== "properties" || !destination?.active || destination.type !== "erp")
    return null;
  const memberships = await database
    .select({ companyId: userCompanyRoles.companyId, role: userCompanyRoles.role, active: users.active })
    .from(userCompanyRoles)
    .innerJoin(users, eq(users.id, userCompanyRoles.userId))
    .where(
      and(
        eq(userCompanyRoles.userId, actor.employeeId),
        inArray(userCompanyRoles.companyId, [trade.sourceCompanyId, trade.destinationCompanyId])
      )
    )
    .for("share");
  const sourceMembership = memberships.find((row) => row.companyId === trade.sourceCompanyId),
    destinationMembership = memberships.find((row) => row.companyId === trade.destinationCompanyId);
  if (
    !sourceMembership?.active ||
    !destinationMembership?.active ||
    !privileged(sourceMembership.role) ||
    !privileged(destinationMembership.role)
  )
    return null;
  return {
    initiatingCompanyId: trade.sourceCompanyId,
    actorUserId: actor.employeeId,
    actorRole: sourceMembership.role,
  };
}

function input(request: LinkedReceiptRequest): ReceiveIntercompanyTradeInput {
  return {
    tradeId: request.tradeId,
    expectedVersion: request.expectedVersion,
    requestKey: request.requestKey,
    postingDate: request.postingDate,
    locationId: request.locationId,
    inventoryAccountId: request.inventoryAccountId,
    arrivalEvidence: request.arrivalEvidence,
    reason: request.reason,
    confirmPhysicalArrival: request.confirmPhysicalArrival,
    confirmNoAdditionalUnpostedCharges: request.confirmNoAdditionalUnpostedCharges,
    ...(request.localCharges?.length ? { localCharges: normalizeLinkedLocalCharges(request.localCharges) } : {}),
  };
}

async function approvedLocalChargesTx(
  database: DbTransaction,
  request: LinkedReceiptRequest,
  data: Awaited<ReturnType<typeof loadTradeTx>>,
  inventoryAccountId: number
) {
  const charges = normalizeLinkedLocalCharges(request.localCharges);
  if (!charges.length) return [];
  if (data.originKind !== "excel") throw new Error("HMD linked local charges require a first Excel-linked receipt");
  const ids = [...new Set(charges.map((charge) => charge.creditAccountId))];
  const selected = await database
    .select()
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.companyId, data.trade.destinationCompanyId),
        inArray(ledgerAccounts.id, ids),
        isNull(ledgerAccounts.deletedAt),
        eq(ledgerAccounts.active, true)
      )
    )
    .for("share");
  const reserved = new Set([
    inventoryAccountId,
    data.policy.destinationGitAccountId,
    data.policy.destinationPayableAccountId,
  ]);
  if (
    selected.length !== ids.length ||
    selected.some((account) => !LINKED_LOCAL_CHARGE_CREDIT_TYPES.has(account.accountType) || reserved.has(account.id))
  ) {
    throw new Error("HMD linked local charge account is unavailable, out of scope or reserved");
  }
  const forbidden = await database.execute<{
    id: number;
  }>(sql`SELECT a.id FROM public.ledger_accounts a WHERE a.company_id=${data.trade.destinationCompanyId} AND a.id IN (${sql.join(
    ids.map((id) => sql`${id}`),
    sql`,`
  )})
    AND (EXISTS(SELECT 1 FROM public.intercompany_account_links l WHERE l.active AND a.id IN(l.source_ledger_account_id,l.dest_ledger_account_id))
    OR EXISTS(SELECT 1 FROM public.company_settings s WHERE s.company_id=${data.trade.destinationCompanyId} AND s.parent_credit_account_id=a.id)
    OR EXISTS(SELECT 1 FROM public.properties_cutover_reporting_pairs p WHERE a.id IN(p.left_ledger_account_id,p.right_ledger_account_id)))`);
  if (forbidden.rows.length) throw new Error("HMD linked local charges cannot credit an enrolled intercompany account");
  return charges;
}

async function authorizeLinkedReceipt(
  context: unknown,
  actor: ConnectorActor,
  companyId: number,
  request: LinkedReceiptRequest
): Promise<boolean> {
  return Boolean(await identityTx(tx(context), actor, companyId, request.tradeId));
}

async function planLinkedReceiptTx(
  database: DbTransaction,
  actor: ConnectorActor,
  companyId: number,
  request: LinkedReceiptRequest
): Promise<ReadyLinkedReceiptPlan | BlockedLinkedReceiptPlan> {
  const identity = await identityTx(database, actor, companyId, request.tradeId);
  if (!identity) throw new Error("HMD linked receipt access denied");
  const receiptInput = input(request);
  const data = await loadTradeTx(database, request.tradeId, true);
  const planned = await planLinkedTradeReceipt(
    { trade: data.trade, fingerprint: receiptFingerprint(receiptInput) },
    database,
    receiptInput
  );
  if (planned.done) return { status: "blocked", code: "already_received" };
  if (
    planned.accountingBasis !== "git" ||
    planned.sourceRevision ||
    new Decimal(receiptInput.allowStockVariance ? 1 : 0).gt(0)
  )
    return { status: "blocked", code: "unsupported_workflow" };
  const landedCost = new Decimal(data.imported.confirmedLandedCost ?? "0").toFixed(2);
  const localCharges = await approvedLocalChargesTx(database, request, data, planned.account.id);
  const localChargeTotal = localCharges.reduce((sum, charge) => sum.plus(charge.amount), new Decimal(0)).toFixed(2);
  const inventoryValue = new Decimal(landedCost).plus(localChargeTotal).toFixed(2);
  const sourceOrderIds = data.source.map((group) => group.po.id);
  const sourceOrderNumbers = data.source.map((group) => group.po.poNumber);
  const journal: ReadyLinkedReceiptPlan["journal"] = [
    { voucherKey: `linked-receipt-${data.trade.id}`, accountId: planned.account.id, side: "debit", amount: landedCost },
    {
      voucherKey: `linked-receipt-${data.trade.id}`,
      accountId: requirePresent(data.policy.destinationGitAccountId),
      side: "credit",
      amount: landedCost,
    },
  ];
  const receiptRows = localCharges.length
    ? exactDestinationReceiptPlan(
        data.destination.lines,
        data.destination.po.itemsTotal ?? "0",
        inventoryValue,
        data.destination.po.discount ?? "0"
      )
    : planned.rows;
  const rows = receiptRows.map((row) => ({
    stockItemId: row.stockItemId,
    quantity: row.quantity,
    landedValue: row.value,
  }));
  const chargeJournals = localCharges.map((charge, position) => ({
    position,
    kind: charge.kind,
    description: charge.description,
    voucherKey: `linked-local-charge-${data.trade.id}-${position}`,
    debitAccountId: planned.account.id,
    creditAccountId: charge.creditAccountId,
    amount: charge.amount,
  }));
  const basis = {
    tradeId: data.trade.id,
    tradeVersion: data.trade.version,
    sourceCompanyId: data.trade.sourceCompanyId,
    destinationCompanyId: data.trade.destinationCompanyId,
    relationshipId: data.trade.relationshipId,
    relationshipVersion: data.policy.version,
    containerId: data.physical.id,
    containerNumber: data.physical.containerNumber,
    sourceOrderIds,
    sourceOrderNumbers,
    destinationOrderId: data.destination.po.id,
    destinationOrderNumber: data.destination.po.poNumber,
    locationId: request.locationId,
    inventoryAccountId: planned.account.id,
    landedCost,
    localCharges,
    localChargeTotal,
    inventoryValue,
    rows,
    journal,
    chargeJournals,
  };
  return { status: "ready", ...basis, effectRevision: revision({ request, ...basis }) };
}

async function planLinkedReceipt(
  context: unknown,
  actor: ConnectorActor,
  companyId: number,
  request: LinkedReceiptRequest
) {
  return planLinkedReceiptTx(tx(context), actor, companyId, request);
}

async function receiveLinkedAtomically(
  context: unknown,
  actor: ConnectorActor,
  companyId: number,
  plan: LinkedReceiptApprovalPlan,
  idempotencyKey: string
): Promise<{ receiptId: string }> {
  const database = tx(context);
  if (idempotencyKey !== plan.request.requestKey) throw new Error("HMD linked receipt idempotency mismatch");
  const identity = await identityTx(database, actor, companyId, plan.request.tradeId);
  if (!identity) throw new Error("HMD linked receipt access denied");
  const fresh = await planLinkedReceiptTx(database, actor, companyId, plan.request);
  if (fresh.status !== "ready" || fresh.effectRevision !== plan.canonicalPlan.effectRevision)
    throw new Error("HMD linked receipt plan changed");
  const receiptInput = input(plan.request);
  const data = await loadTradeTx(database, plan.request.tradeId, true);
  const receivingIdentity = { ...identity, initiatingCompanyId: fresh.destinationCompanyId };
  const result = await applyLinkedTradeReceiptTx(
    database,
    receiptInput,
    receivingIdentity,
    { trade: data.trade, fingerprint: receiptFingerprint(receiptInput) },
    false
  );
  if (
    result.replayed ||
    result.landedCost !== fresh.landedCost ||
    result.inventoryValue !== fresh.inventoryValue ||
    result.localChargeTotal !== fresh.localChargeTotal
  )
    throw new Error("HMD linked receipt canonical result mismatch");
  const [receipt] = await database
    .select()
    .from(intercompanyDestinationReceipts)
    .where(
      and(
        eq(intercompanyDestinationReceipts.id, result.receiptId),
        eq(intercompanyDestinationReceipts.tradeId, fresh.tradeId),
        eq(intercompanyDestinationReceipts.destinationCompanyId, fresh.destinationCompanyId)
      )
    )
    .limit(1);
  if (
    !receipt ||
    receipt.locationId !== fresh.locationId ||
    receipt.inventoryAccountId !== fresh.inventoryAccountId ||
    receipt.gitAccountId !== fresh.journal[1].accountId ||
    receipt.receiptVoucherId == null ||
    receipt.requestKey !== plan.request.requestKey ||
    receipt.accountingBasis !== "git" ||
    new Decimal(receipt.landedCost).toFixed(2) !== fresh.landedCost ||
    new Decimal(receipt.localChargeTotal).toFixed(2) !== fresh.localChargeTotal
  )
    throw new Error("HMD linked receipt readback failed");
  const items = await database
    .select()
    .from(intercompanyDestinationReceiptItems)
    .where(eq(intercompanyDestinationReceiptItems.receiptId, receipt.id));
  const expected = [...fresh.rows].sort((a, b) => a.stockItemId - b.stockItemId),
    actual = items
      .map((row) => ({
        stockItemId: row.stockItemId,
        quantity: new Decimal(row.quantity).toFixed(3),
        landedValue: new Decimal(row.landedValue).toFixed(2),
        moved: new Decimal(row.valueMoved).toFixed(2),
      }))
      .sort((a, b) => a.stockItemId - b.stockItemId);
  if (
    actual.length !== expected.length ||
    actual.some(
      (row, index) =>
        row.stockItemId !== expected[index].stockItemId ||
        row.quantity !== expected[index].quantity ||
        row.landedValue !== expected[index].landedValue ||
        row.moved !== expected[index].landedValue
    )
  )
    throw new Error("HMD linked receipt allocation readback failed");
  const balances = await database
    .select()
    .from(inventory)
    .where(
      and(
        eq(inventory.companyId, fresh.destinationCompanyId),
        eq(inventory.locationId, fresh.locationId),
        inArray(
          inventory.stockItemId,
          expected.map((row) => row.stockItemId)
        )
      )
    );
  if (
    balances.length !== expected.length ||
    expected.some((row) => {
      const balance = balances.find((item) => item.stockItemId === row.stockItemId);
      return (
        !balance ||
        new Decimal(balance.quantity).lt(row.quantity) ||
        new Decimal(balance.totalValue).lt(row.landedValue)
      );
    })
  )
    throw new Error("HMD linked receipt inventory readback failed");
  const entries = await database
    .select()
    .from(voucherEntries)
    .where(eq(voucherEntries.voucherId, receipt.receiptVoucherId));
  const debit = entries
    .filter((row) => row.ledgerAccountId === fresh.inventoryAccountId)
    .reduce((sum, row) => sum.plus(row.debitAmount ?? "0"), new Decimal(0));
  const credit = entries
    .filter((row) => row.ledgerAccountId === receipt.gitAccountId)
    .reduce((sum, row) => sum.plus(row.creditAmount ?? "0"), new Decimal(0));
  if (entries.length !== 2 || !debit.eq(fresh.landedCost) || !credit.eq(fresh.landedCost) || !debit.eq(credit))
    throw new Error("HMD linked receipt GIT settlement readback failed");
  const chargeRows = await database
    .select({
      position: intercompanyReceiptLocalChargeVouchers.position,
      kind: intercompanyReceiptLocalChargeVouchers.kind,
      amount: intercompanyReceiptLocalChargeVouchers.amount,
      voucherId: intercompanyReceiptLocalChargeVouchers.voucherId,
      companyId: vouchers.companyId,
      voucherType: vouchers.voucherType,
      ledgerAccountId: voucherEntries.ledgerAccountId,
      debitAmount: voucherEntries.debitAmount,
      creditAmount: voucherEntries.creditAmount,
    })
    .from(intercompanyReceiptLocalChargeVouchers)
    .innerJoin(vouchers, eq(vouchers.id, intercompanyReceiptLocalChargeVouchers.voucherId))
    .innerJoin(voucherEntries, eq(voucherEntries.voucherId, vouchers.id))
    .where(eq(intercompanyReceiptLocalChargeVouchers.tradeId, fresh.tradeId));
  if (chargeRows.length !== fresh.chargeJournals.length * 2)
    throw new Error("HMD linked local charge voucher count mismatch");
  for (const effect of fresh.chargeJournals) {
    const rows = chargeRows.filter(
      (row) => row.position === effect.position && row.kind === effect.kind && new Decimal(row.amount).eq(effect.amount)
    );
    const debitRow = rows.find(
      (row) =>
        row.ledgerAccountId === effect.debitAccountId &&
        new Decimal(row.debitAmount ?? "0").eq(effect.amount) &&
        new Decimal(row.creditAmount ?? "0").isZero()
    );
    const creditRow = rows.find(
      (row) =>
        row.ledgerAccountId === effect.creditAccountId &&
        new Decimal(row.creditAmount ?? "0").eq(effect.amount) &&
        new Decimal(row.debitAmount ?? "0").isZero()
    );
    if (
      rows.length !== 2 ||
      !debitRow ||
      !creditRow ||
      rows.some(
        (row) =>
          row.companyId !== fresh.destinationCompanyId ||
          row.voucherType !== "Payment" ||
          row.voucherId !== rows[0].voucherId
      )
    )
      throw new Error("HMD linked local charge journal readback failed");
  }
  const [trade] = await database.select().from(intercompanyTrades).where(eq(intercompanyTrades.id, fresh.tradeId));
  const [audit] = await database
    .select({ id: intercompanyAuditEvents.id, payload: intercompanyAuditEvents.payload })
    .from(intercompanyAuditEvents)
    .where(
      and(
        eq(intercompanyAuditEvents.eventKey, `ic-destination-stock-received:${receipt.id}`),
        eq(intercompanyAuditEvents.sourceCompanyId, fresh.sourceCompanyId)
      )
    )
    .limit(1);
  const auditPayload = audit?.payload as
    | {
        localCharges?: unknown;
        localChargeTotal?: unknown;
        inventoryValue?: unknown;
        localChargeVoucherIds?: unknown;
        noPropertiesStockCreated?: unknown;
        noAdditionalSupplierLiabilityCreated?: unknown;
      }
    | undefined;
  if (
    !trade ||
    trade.originalSupplierPoId == null ||
    !fresh.sourceOrderIds.includes(trade.originalSupplierPoId) ||
    trade.destinationPoId !== fresh.destinationOrderId ||
    !auditPayload
  )
    throw new Error("HMD linked receipt provenance readback failed");
  if (JSON.stringify(stable(auditPayload.localCharges)) !== JSON.stringify(stable(fresh.localCharges)))
    throw new Error("HMD linked receipt local charge audit mismatch");
  if (auditPayload.localChargeTotal !== fresh.localChargeTotal || auditPayload.inventoryValue !== fresh.inventoryValue)
    throw new Error("HMD linked receipt value audit mismatch");
  if (
    !Array.isArray(auditPayload.localChargeVoucherIds) ||
    auditPayload.localChargeVoucherIds.length !== fresh.chargeJournals.length
  )
    throw new Error("HMD linked receipt voucher audit mismatch");
  if (auditPayload.noPropertiesStockCreated !== true || auditPayload.noAdditionalSupplierLiabilityCreated !== true)
    throw new Error("HMD linked receipt isolation audit mismatch");
  return { receiptId: `linked-receipt-${receipt.id}` };
}

export function createHmdLinkedReceiptServices(input: { erpCommit: string }): LinkedReceiptServices<unknown> {
  if (!/^[a-f0-9]{40}$/.test(input.erpCommit)) throw new Error("Invalid HMD ERP revision");
  return Object.freeze({ authorizeLinkedReceipt, planLinkedReceipt, receiveLinkedAtomically });
}

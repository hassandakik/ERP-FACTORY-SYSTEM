import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { and, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import type { PoolClient } from "pg";

import {
  companies,
  intercompanyAuditEvents,
  intercompanyDestinationReceiptItems,
  intercompanyDestinationReceipts,
  intercompanyTrades,
  inventory,
  userCompanyRoles,
  users,
  voucherEntries,
} from "@shared/schema";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { DbTransaction } from "../../db";
import {
  applyLinkedTradeReceiptTx,
  receiptFingerprint,
  type ReceiveIntercompanyTradeInput,
} from "../intercompany/receipt";
import { planLinkedTradeReceipt } from "../intercompany/planLinkedTradeReceipt";
import { loadTradeTx, type EditIdentity } from "../intercompany/tradeSync";
import type {
  BlockedLinkedReceiptPlan,
  LinkedReceiptApprovalPlan,
  LinkedReceiptRequest,
  LinkedReceiptServices,
  ReadyLinkedReceiptPlan,
} from "../../../../hmd-system-connector/src/inventory/index.mjs";

type ConnectorActor = { employeeId: string };

function tx(context: unknown): DbTransaction {
  if (!context || typeof (context as PoolClient).query !== "function") throw new Error("HMD transaction required");
  return drizzle(context as PoolClient) as unknown as DbTransaction;
}

function privileged(role: string): boolean {
  return hasRolePermission(role, "company.owner_or_developer") || hasRolePermission(role, "company.admin");
}

function revision(value: unknown): string {
  const stable = (child: unknown): unknown => {
    if (Array.isArray(child)) return child.map(stable);
    if (child && typeof child === "object") return Object.fromEntries(Object.entries(child as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, stable(item)]));
    return child;
  };
  return `hmd-linked-receipt-${createHash("sha256").update(JSON.stringify(stable(value))).digest("hex")}`;
}

async function identityTx(database: DbTransaction, actor: ConnectorActor, companyId: number, tradeId: number): Promise<EditIdentity | null> {
  if (!actor?.employeeId || !Number.isSafeInteger(companyId) || companyId < 1 || !Number.isSafeInteger(tradeId) || tradeId < 1) return null;
  const [trade] = await database.select().from(intercompanyTrades).where(eq(intercompanyTrades.id, tradeId)).for("share");
  if (!trade || trade.state !== "active" || trade.sourceCompanyId !== companyId || trade.sourceCompanyId === trade.destinationCompanyId) return null;
  const pair = await database.select({ id: companies.id, type: companies.companyType, active: companies.active }).from(companies).where(inArray(companies.id, [trade.sourceCompanyId, trade.destinationCompanyId])).for("share");
  const source = pair.find((row) => row.id === trade.sourceCompanyId),destination = pair.find((row) => row.id === trade.destinationCompanyId);
  if (!source?.active || source.type !== "properties" || !destination?.active || destination.type !== "erp") return null;
  const memberships = await database.select({ companyId: userCompanyRoles.companyId, role: userCompanyRoles.role, active: users.active }).from(userCompanyRoles).innerJoin(users, eq(users.id, userCompanyRoles.userId)).where(and(eq(userCompanyRoles.userId, actor.employeeId), inArray(userCompanyRoles.companyId, [trade.sourceCompanyId, trade.destinationCompanyId]))).for("share");
  const sourceMembership = memberships.find((row) => row.companyId === trade.sourceCompanyId),destinationMembership = memberships.find((row) => row.companyId === trade.destinationCompanyId);
  if (!sourceMembership?.active || !destinationMembership?.active || !privileged(sourceMembership.role) || !privileged(destinationMembership.role)) return null;
  return { initiatingCompanyId: trade.sourceCompanyId, actorUserId: actor.employeeId, actorRole: sourceMembership.role };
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
  };
}

async function authorizeLinkedReceipt(context: unknown, actor: ConnectorActor, companyId: number, request: LinkedReceiptRequest): Promise<boolean> {
  return Boolean(await identityTx(tx(context), actor, companyId, request.tradeId));
}

async function planLinkedReceiptTx(database: DbTransaction, actor: ConnectorActor, companyId: number, request: LinkedReceiptRequest): Promise<ReadyLinkedReceiptPlan | BlockedLinkedReceiptPlan> {
  const identity = await identityTx(database, actor, companyId, request.tradeId);
  if (!identity) throw new Error("HMD linked receipt access denied");
  const receiptInput = input(request);
  const data = await loadTradeTx(database, request.tradeId, true);
  const planned = await planLinkedTradeReceipt({ trade: data.trade, fingerprint: receiptFingerprint(receiptInput) }, database, receiptInput);
  if (planned.done) return { status: "blocked", code: "already_received" };
  if (planned.accountingBasis !== "git" || planned.sourceRevision || new Decimal(receiptInput.allowStockVariance ? 1 : 0).gt(0)) return { status: "blocked", code: "unsupported_workflow" };
  const landedCost = new Decimal(data.imported.confirmedLandedCost ?? "0").toFixed(2);
  const sourceOrderIds = data.source.map((group) => group.po.id);
  const sourceOrderNumbers = data.source.map((group) => group.po.poNumber);
  const journal: ReadyLinkedReceiptPlan["journal"] = [
    { voucherKey: `linked-receipt-${data.trade.id}`, accountId: planned.account.id, side: "debit", amount: landedCost },
    { voucherKey: `linked-receipt-${data.trade.id}`, accountId: data.policy.destinationGitAccountId!, side: "credit", amount: landedCost },
  ];
  const rows = planned.rows.map((row) => ({ stockItemId: row.stockItemId, quantity: row.quantity, landedValue: row.value }));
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
    inventoryValue: landedCost,
    rows,
    journal,
  };
  return { status: "ready", ...basis, effectRevision: revision({ request, ...basis }) };
}

async function planLinkedReceipt(context: unknown, actor: ConnectorActor, companyId: number, request: LinkedReceiptRequest) {
  return planLinkedReceiptTx(tx(context), actor, companyId, request);
}

async function receiveLinkedAtomically(context: unknown, actor: ConnectorActor, companyId: number, plan: LinkedReceiptApprovalPlan, idempotencyKey: string): Promise<{ receiptId: string }> {
  const database = tx(context);
  if (idempotencyKey !== plan.request.requestKey) throw new Error("HMD linked receipt idempotency mismatch");
  const identity = await identityTx(database, actor, companyId, plan.request.tradeId);
  if (!identity) throw new Error("HMD linked receipt access denied");
  const fresh = await planLinkedReceiptTx(database, actor, companyId, plan.request);
  if (fresh.status !== "ready" || fresh.effectRevision !== plan.canonicalPlan.effectRevision) throw new Error("HMD linked receipt plan changed");
  const receiptInput = input(plan.request);
  const data = await loadTradeTx(database, plan.request.tradeId, true);
  const result = await applyLinkedTradeReceiptTx(database, receiptInput, identity, { trade: data.trade, fingerprint: receiptFingerprint(receiptInput) }, false);
  if (result.replayed || result.landedCost !== fresh.landedCost || result.inventoryValue !== fresh.inventoryValue || result.localChargeTotal !== "0.00") throw new Error("HMD linked receipt canonical result mismatch");
  const [receipt] = await database.select().from(intercompanyDestinationReceipts).where(and(eq(intercompanyDestinationReceipts.id, result.receiptId), eq(intercompanyDestinationReceipts.tradeId, fresh.tradeId), eq(intercompanyDestinationReceipts.destinationCompanyId, fresh.destinationCompanyId))).limit(1);
  if (!receipt || receipt.locationId !== fresh.locationId || receipt.inventoryAccountId !== fresh.inventoryAccountId || receipt.gitAccountId !== fresh.journal[1].accountId || receipt.receiptVoucherId == null || receipt.requestKey !== plan.request.requestKey || receipt.accountingBasis !== "git" || new Decimal(receipt.landedCost).toFixed(2) !== fresh.landedCost) throw new Error("HMD linked receipt readback failed");
  const items = await database.select().from(intercompanyDestinationReceiptItems).where(eq(intercompanyDestinationReceiptItems.receiptId, receipt.id));
  const expected = [...fresh.rows].sort((a, b) => a.stockItemId - b.stockItemId),actual = items.map((row) => ({ stockItemId: row.stockItemId, quantity: new Decimal(row.quantity).toFixed(3), landedValue: new Decimal(row.landedValue).toFixed(2), moved: new Decimal(row.valueMoved).toFixed(2) })).sort((a, b) => a.stockItemId - b.stockItemId);
  if (actual.length !== expected.length || actual.some((row, index) => row.stockItemId !== expected[index].stockItemId || row.quantity !== expected[index].quantity || row.landedValue !== expected[index].landedValue || row.moved !== expected[index].landedValue)) throw new Error("HMD linked receipt allocation readback failed");
  const balances = await database.select().from(inventory).where(and(eq(inventory.companyId, fresh.destinationCompanyId), eq(inventory.locationId, fresh.locationId), inArray(inventory.stockItemId, expected.map((row) => row.stockItemId))));
  if (balances.length !== expected.length || expected.some((row) => { const balance = balances.find((item) => item.stockItemId === row.stockItemId); return !balance || new Decimal(balance.quantity).lt(row.quantity) || new Decimal(balance.totalValue).lt(row.landedValue); })) throw new Error("HMD linked receipt inventory readback failed");
  const entries = await database.select().from(voucherEntries).where(eq(voucherEntries.voucherId, receipt.receiptVoucherId));
  const debit = entries.filter((row) => row.ledgerAccountId === fresh.inventoryAccountId).reduce((sum, row) => sum.plus(row.debitAmount ?? "0"), new Decimal(0));
  const credit = entries.filter((row) => row.ledgerAccountId === receipt.gitAccountId).reduce((sum, row) => sum.plus(row.creditAmount ?? "0"), new Decimal(0));
  if (entries.length !== 2 || !debit.eq(fresh.landedCost) || !credit.eq(fresh.landedCost) || !debit.eq(credit)) throw new Error("HMD linked receipt GIT settlement readback failed");
  const [trade] = await database.select().from(intercompanyTrades).where(eq(intercompanyTrades.id, fresh.tradeId));
  const [audit] = await database.select({ id: intercompanyAuditEvents.id }).from(intercompanyAuditEvents).where(and(eq(intercompanyAuditEvents.eventKey, `ic-destination-stock-received:${receipt.id}`), eq(intercompanyAuditEvents.sourceCompanyId, fresh.sourceCompanyId))).limit(1);
  if (!trade || trade.originalSupplierPoId == null || !fresh.sourceOrderIds.includes(trade.originalSupplierPoId) || trade.destinationPoId !== fresh.destinationOrderId || !audit) throw new Error("HMD linked receipt provenance readback failed");
  return { receiptId: `linked-receipt-${receipt.id}` };
}

export function createHmdLinkedReceiptServices(input: { erpCommit: string }): LinkedReceiptServices<unknown> {
  if (!/^[a-f0-9]{40}$/.test(input.erpCommit)) throw new Error("Invalid HMD ERP revision");
  return Object.freeze({ authorizeLinkedReceipt, planLinkedReceipt, receiveLinkedAtomically });
}

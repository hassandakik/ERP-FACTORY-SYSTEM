import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { and, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import type { PoolClient } from "pg";

import {
  companies,
  intercompanyAuditEvents,
  intercompanyTrades,
  inventory,
  userCompanyRoles,
  users,
  vouchers,
  voucherEntries,
} from "@shared/schema";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { DbTransaction } from "../../db";
import { canonicalStockMovements } from "../inventory/canonicalStockMovementTables";
import {
  correctLinkedReceiptTx,
  planLinkedReceiptReversalTx,
  type CorrectLinkedReceiptInput,
} from "../intercompany/correctLinkedReceipt";
import { withCommittedHistoricalLifecycleTx } from "../intercompany/historical-receipt/committedHistoricalLifecycleAuthority";
import type { EditIdentity } from "../intercompany/tradeSync";
import type { Trade } from "../intercompany/tradeSyncLoadTradeTx";
import { createTenantDatabaseScope, runWithDatabaseScopeRuntimeContext } from "../security/databaseScopeRuntimeContext";
import type {
  LinkedReceiptReversalApprovalPlan,
  LinkedReceiptReversalRequest,
  LinkedReceiptReversalServices,
  ReadyLinkedReceiptReversalPlan,
} from "../../../../hmd-system-connector/src/inventory/index.mjs";

type ConnectorActor = { employeeId: string };
type Access = { trade: Trade; identity: EditIdentity };

function tx(context: unknown): DbTransaction {
  if (!context || typeof (context as PoolClient).query !== "function") throw new Error("HMD transaction required");
  return drizzle(context as PoolClient) as unknown as DbTransaction;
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
  return `hmd-linked-receipt-reversal-${createHash("sha256")
    .update(JSON.stringify(stable(value)))
    .digest("hex")}`;
}

async function accessTx(
  database: DbTransaction,
  actor: ConnectorActor,
  sourceCompanyId: number,
  tradeId: number
): Promise<Access | null> {
  if (!actor?.employeeId || !Number.isSafeInteger(sourceCompanyId) || sourceCompanyId < 1) return null;
  const [trade] = await database
    .select()
    .from(intercompanyTrades)
    .where(eq(intercompanyTrades.id, tradeId))
    .for("share");
  if (
    !trade ||
    trade.state !== "active" ||
    trade.sourceCompanyId !== sourceCompanyId ||
    trade.sourceCompanyId === trade.destinationCompanyId
  )
    return null;
  const pair = await database
    .select({ id: companies.id, type: companies.companyType, active: companies.active })
    .from(companies)
    .where(inArray(companies.id, [trade.sourceCompanyId, trade.destinationCompanyId]))
    .for("share");
  const source = pair.find((row) => row.id === trade.sourceCompanyId);
  const destination = pair.find((row) => row.id === trade.destinationCompanyId);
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
  const sourceMembership = memberships.find((row) => row.companyId === trade.sourceCompanyId);
  const destinationMembership = memberships.find((row) => row.companyId === trade.destinationCompanyId);
  if (
    !sourceMembership?.active ||
    !destinationMembership?.active ||
    !privileged(sourceMembership.role) ||
    !privileged(destinationMembership.role)
  )
    return null;
  return {
    trade,
    identity: {
      initiatingCompanyId: trade.destinationCompanyId,
      actorUserId: actor.employeeId,
      actorRole: destinationMembership.role,
    },
  };
}

function correctionInput(request: LinkedReceiptReversalRequest): CorrectLinkedReceiptInput {
  return {
    tradeId: request.tradeId,
    expectedVersion: request.expectedVersion,
    receiptId: request.receiptId,
    requestKey: request.requestKey,
    action: "reverse",
    postingDate: request.postingDate,
    reason: request.reason,
    confirmedLocalChargeCorrection: false,
  };
}

function scoped<T>(access: Access, work: () => Promise<T>): Promise<T> {
  return runWithDatabaseScopeRuntimeContext(
    createTenantDatabaseScope(
      access.trade.destinationCompanyId,
      [access.trade.sourceCompanyId, access.trade.destinationCompanyId],
      "authorized-companies"
    ),
    work
  );
}

async function authorizeLinkedReceiptReversal(
  context: unknown,
  actor: ConnectorActor,
  companyId: number,
  request: LinkedReceiptReversalRequest
): Promise<boolean> {
  return Boolean(await accessTx(tx(context), actor, companyId, request.tradeId));
}

async function planTx(
  database: DbTransaction,
  actor: ConnectorActor,
  companyId: number,
  request: LinkedReceiptReversalRequest
): Promise<ReadyLinkedReceiptReversalPlan> {
  const access = await accessTx(database, actor, companyId, request.tradeId);
  if (!access) throw new Error("HMD linked receipt reversal access denied");
  const effect = await scoped(access, () =>
    withCommittedHistoricalLifecycleTx(database, access.trade, access.identity, "receipt", () =>
      planLinkedReceiptReversalTx(database, access.trade, correctionInput(request), access.identity)
    )
  );
  const ready = { status: "ready" as const, ...effect };
  return { ...ready, effectRevision: revision({ request, ready }) };
}

async function planLinkedReceiptReversal(
  context: unknown,
  actor: ConnectorActor,
  companyId: number,
  request: LinkedReceiptReversalRequest
) {
  return planTx(tx(context), actor, companyId, request);
}

function same(left: unknown, right: unknown): boolean {
  return JSON.stringify(stable(left)) === JSON.stringify(stable(right));
}

async function reverseLinkedReceiptAtomically(
  context: unknown,
  actor: ConnectorActor,
  companyId: number,
  approval: LinkedReceiptReversalApprovalPlan,
  idempotencyKey: string
): Promise<{ receiptId: string }> {
  const database = tx(context);
  if (idempotencyKey !== approval.request.requestKey) throw new Error("HMD linked receipt reversal key mismatch");
  const access = await accessTx(database, actor, companyId, approval.request.tradeId);
  if (!access) throw new Error("HMD linked receipt reversal access denied");
  const fresh = await planTx(database, actor, companyId, approval.request);
  if (!same(fresh, approval.canonicalPlan)) throw new Error("HMD linked receipt reversal plan changed");
  const result = await scoped(access, () =>
    correctLinkedReceiptTx(database, access.trade, correctionInput(approval.request), access.identity)
  );
  if (
    result.tradeId !== fresh.tradeId ||
    result.reversedReceiptId !== fresh.receiptId ||
    result.replacementReceiptId !== null
  )
    throw new Error("HMD linked receipt reversal result mismatch");

  const [event] = await database
    .select()
    .from(intercompanyAuditEvents)
    .where(eq(intercompanyAuditEvents.eventKey, `ic-linked-receipt-reversed:${fresh.receiptId}`));
  const payload = event?.payload as
    { receiptReversalVoucherId?: unknown; localReversalVoucherId?: unknown; movementIds?: unknown } | undefined;
  if (
    !event ||
    event.eventType !== "intercompany-linked-receipt-reversed" ||
    event.sourceCompanyId !== fresh.sourceCompanyId ||
    event.relationshipId !== fresh.relationshipId ||
    !payload ||
    typeof payload.receiptReversalVoucherId !== "number" ||
    payload.localReversalVoucherId !== null ||
    !Array.isArray(payload.movementIds) ||
    payload.movementIds.length !== fresh.rows.length
  )
    throw new Error("HMD linked receipt reversal audit readback failed");

  const voucherIds = [fresh.originalVouchers[0].voucherId, payload.receiptReversalVoucherId];
  const voucherRows = await database
    .select({
      id: vouchers.id,
      deletedAt: vouchers.deletedAt,
      reversalOfVoucherId: vouchers.reversalOfVoucherId,
      accountId: voucherEntries.ledgerAccountId,
      debit: voucherEntries.debitAmount,
      credit: voucherEntries.creditAmount,
    })
    .from(vouchers)
    .innerJoin(voucherEntries, eq(voucherEntries.voucherId, vouchers.id))
    .where(and(eq(vouchers.companyId, fresh.destinationCompanyId), inArray(vouchers.id, voucherIds)));
  const original = voucherRows.filter((row) => row.id === fresh.originalVouchers[0].voucherId);
  const reversal = voucherRows.filter((row) => row.id === payload.receiptReversalVoucherId);
  const exact = (
    rows: typeof voucherRows,
    expected: ReadyLinkedReceiptReversalPlan["originalVouchers"][number]["lines"]
  ) =>
    rows.length === expected.length &&
    expected.every((line) =>
      rows.some(
        (row) =>
          row.accountId === line.accountId &&
          new Decimal(line.side === "debit" ? (row.debit ?? "0") : (row.credit ?? "0")).eq(line.amount) &&
          new Decimal(line.side === "debit" ? (row.credit ?? "0") : (row.debit ?? "0")).isZero()
      )
    );
  if (
    !exact(original, fresh.originalVouchers[0].lines) ||
    !exact(reversal, fresh.reversalVouchers[0].lines) ||
    original.some((row) => row.deletedAt !== null) ||
    reversal.some((row) => row.deletedAt !== null || row.reversalOfVoucherId !== null)
  )
    throw new Error("HMD linked receipt reversal voucher readback failed");

  const balances = await database
    .select()
    .from(inventory)
    .where(
      and(
        eq(inventory.companyId, fresh.destinationCompanyId),
        eq(inventory.locationId, fresh.locationId),
        inArray(
          inventory.stockItemId,
          fresh.rows.map((row) => row.stockItemId)
        )
      )
    );
  const movements = await database
    .select()
    .from(canonicalStockMovements)
    .where(inArray(canonicalStockMovements.id, payload.movementIds as number[]));
  if (
    balances.length !== fresh.rows.length ||
    movements.length !== fresh.rows.length ||
    fresh.rows.some((row) => {
      const balance = balances.find((item) => item.stockItemId === row.stockItemId);
      const movement = movements.find((item) => item.reversalOfMovementId === row.originalMovementId);
      return (
        !balance ||
        !movement ||
        movement.movementKind !== "reversal" ||
        new Decimal(balance.quantity).toFixed(3) !== row.afterQuantity ||
        new Decimal(balance.totalValue).toFixed(2) !== row.afterValue ||
        !new Decimal(movement.quantityDelta).eq(new Decimal(row.quantity).negated())
      );
    })
  )
    throw new Error("HMD linked receipt reversal inventory readback failed");
  return { receiptId: `linked-receipt-reversal-${fresh.receiptId}` };
}

export function createHmdLinkedReceiptReversalServices(input: {
  erpCommit: string;
}): LinkedReceiptReversalServices<unknown> {
  if (!/^[a-f0-9]{40}$/.test(input.erpCommit)) throw new Error("Invalid HMD ERP revision");
  return Object.freeze({
    authorizeLinkedReceiptReversal,
    planLinkedReceiptReversal,
    reverseLinkedReceiptAtomically,
  });
}

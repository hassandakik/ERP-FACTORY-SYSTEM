import { periodicCorrection } from "./periodicCorrection";
import { receiptRoles } from "./linkedReceiptAccess";
import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { and, eq, inArray } from "drizzle-orm";
import { connectorTransaction } from "./connectorTransaction";
import type { PoolClient } from "pg";

import { intercompanyAuditEvents, intercompanyTrades, inventory, vouchers, voucherEntries } from "@shared/schema";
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
} from "hmd-system-connector/inventory";

type ConnectorActor = { employeeId: string };
type Access = { trade: Trade; identity: EditIdentity };

function tx(context: unknown): DbTransaction {
  if (!context || typeof (context as PoolClient).query !== "function") throw new Error("HMD transaction required");
  return connectorTransaction(context as PoolClient);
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
  const roles = await receiptRoles(database, actor, trade);
  if (!roles) return null;
  const { destinationMembership } = roles;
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
    confirmedLocalChargeCorrection: request.confirmedLocalChargeCorrection === true,
    localChargeEvidence: request.localChargeEvidence,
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
  if (request.periodicVersion) {
    const plan = await scoped(access, () =>
      withCommittedHistoricalLifecycleTx(database, access.trade, access.identity, "receipt-correction", () =>
        periodicCorrection(database, access.trade, actor, request)
      )
    );
    return { ...plan.effect, effectRevision: revision({ request, ready: plan.effect, proof: plan.proof }) };
  }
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
  if (fresh.accountingBasis === "historical-periodic") {
    await scoped(access, () =>
      withCommittedHistoricalLifecycleTx(database, access.trade, access.identity, "receipt-correction", async () => {
        const plan = await periodicCorrection(database, access.trade, actor, approval.request);
        if (fresh.effectRevision !== revision({ request: approval.request, ready: plan.effect, proof: plan.proof }))
          throw new Error("Periodic receipt changed");
        await plan.apply();
      })
    );
    return { receiptId: `linked-periodic-reversal-${fresh.receiptId}` };
  }
  const result = await scoped(access, () =>
    correctLinkedReceiptTx(database, access.trade, correctionInput(approval.request), access.identity)
  );
  if (
    result.tradeId !== fresh.tradeId ||
    result.reversedReceiptId !== fresh.receiptId ||
    result.replacementReceiptId !== null
  )
    throw new Error("HMD linked receipt reversal result mismatch");

  const payload = await readReversalEvent(database, fresh);
  await verifyReversalVouchers(database, fresh, payload);
  await verifyReversalStock(database, fresh, payload);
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

async function readReversalEvent(database: DbTransaction, fresh: ReadyLinkedReceiptReversalPlan) {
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
    !validLocalVoucher(fresh.originalVouchers.length, payload.localReversalVoucherId) ||
    !Array.isArray(payload.movementIds) ||
    payload.movementIds.length !== fresh.rows.length
  )
    throw new Error("HMD linked receipt reversal audit readback failed");

  return {
    localId: localVoucherId(payload.localReversalVoucherId),
    receiptReversalVoucherId: payload.receiptReversalVoucherId,
    movementIds: payload.movementIds,
  };
}

async function verifyReversalVouchers(
  database: DbTransaction,
  fresh: ReadyLinkedReceiptReversalPlan,
  payload: Awaited<ReturnType<typeof readReversalEvent>>
) {
  const ids = [payload.receiptReversalVoucherId, ...(payload.localId === null ? [] : [payload.localId])];
  const voucherIds = [...fresh.originalVouchers.map((v) => v.voucherId), ...ids];
  if (new Set(voucherIds).size !== voucherIds.length) throw new Error("Duplicate reversal journal");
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
  const verify = (id: number, lines: ReadyLinkedReceiptReversalPlan["originalVouchers"][number]["lines"]) => {
    const remaining = voucherRows.filter((row) => row.id === id);
    for (const line of lines) {
      const index = remaining.findIndex(
        (row) =>
          row.accountId === line.accountId &&
          row.deletedAt === null &&
          row.reversalOfVoucherId === null &&
          new Decimal(row.debit ?? 0).eq(line.side === "debit" ? line.amount : 0) &&
          new Decimal(row.credit ?? 0).eq(line.side === "credit" ? line.amount : 0)
      );
      if (index < 0) throw new Error("HMD linked receipt reversal voucher readback failed");
      remaining.splice(index, 1);
    }
    if (remaining.length) throw new Error("Extra receipt journal entries");
  };
  fresh.originalVouchers.forEach((v) => verify(v.voucherId, v.lines));
  fresh.reversalVouchers.forEach((v, i) => verify(ids[i], v.lines));
}

async function verifyReversalStock(
  database: DbTransaction,
  fresh: ReadyLinkedReceiptReversalPlan,
  payload: Awaited<ReturnType<typeof readReversalEvent>>
) {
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
}
function validLocalVoucher(count: number, id: unknown) {
  return count === 2 ? typeof id === "number" : id === null;
}
function localVoucherId(id: unknown) {
  return typeof id === "number" ? id : null;
}

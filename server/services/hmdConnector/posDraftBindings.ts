import Decimal from "decimal.js";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { connectorTransaction } from "./connectorTransaction";
import type { PoolClient } from "pg";

import { auditLog, inventory, stockItems, voucherEntries, vouchers } from "@shared/schema";
import type { DbTransaction } from "../../db";
import {
  createDraftPosSaleTx,
  deleteDraftPosSaleTx,
  getDraftPosSaleByIdTx,
  updateDraftPosSaleTx,
  type DraftPosSaleDetail,
} from "../../storage/pos/drafts";
import { writeAuditEvent } from "../audit/auditService";
import type { RemainingBinding, RemainingPlan } from "hmd-system-connector/remaining";
import { authorizePosDraft } from "./posDraftAuthorization";
import { money, quantity, same, stable } from "./posDraftValues";

type Actor = { employeeId: string };
type DraftLine = { stockItemId: number; quantity: string; rate: string; amount: string };
type DraftFields = { locationId: number; items: DraftLine[]; notes: string; total: string };
type DraftReadRequest = { draftId: number; locationId: number };
type DraftCreateRequest = DraftFields & { clientReference: string };
type DraftUpdateRequest = DraftFields & { draftId: number; expectedRevision: string };
type DraftDeleteRequest = { draftId: number; locationId: number; expectedRevision: string; reason: string };

function client(context: unknown): PoolClient {
  if (!context || typeof (context as PoolClient).query !== "function") throw new Error("HMD transaction required");
  return context as PoolClient;
}

function transaction(context: unknown): DbTransaction {
  return connectorTransaction(client(context));
}

async function assertItems(tx: DbTransaction, companyId: number, items: readonly DraftLine[]): Promise<void> {
  const ids = [...items].map((item) => item.stockItemId).sort((left, right) => left - right);
  const rows = await tx
    .select({ id: stockItems.id })
    .from(stockItems)
    .where(
      and(
        eq(stockItems.companyId, companyId),
        eq(stockItems.active, true),
        isNull(stockItems.deletedAt),
        inArray(stockItems.id, ids)
      )
    )
    .orderBy(asc(stockItems.id))
    .for("share");
  if (rows.length !== ids.length || rows.some((row, index) => row.id !== ids[index])) {
    throw new Error("HMD POS draft item scope changed");
  }
}

async function impactDigests(tx: DbTransaction, companyId: number, locationId: number, itemIds: number[]) {
  const ids = [...new Set(itemIds)].sort((left, right) => left - right);
  const stock = ids.length
    ? await tx
        .select({
          stockItemId: inventory.stockItemId,
          quantity: inventory.quantity,
          totalValue: inventory.totalValue,
        })
        .from(inventory)
        .where(
          and(
            eq(inventory.companyId, companyId),
            eq(inventory.locationId, locationId),
            inArray(inventory.stockItemId, ids)
          )
        )
        .orderBy(asc(inventory.stockItemId))
    : [];
  const ledger = await tx
    .select({
      voucherId: vouchers.id,
      deletedAt: vouchers.deletedAt,
      entryId: voucherEntries.id,
      debit: voucherEntries.debitAmount,
      credit: voucherEntries.creditAmount,
    })
    .from(vouchers)
    .leftJoin(voucherEntries, eq(voucherEntries.voucherId, vouchers.id))
    .where(eq(vouchers.companyId, companyId))
    .orderBy(asc(vouchers.id), asc(voucherEntries.id));
  return {
    stockDigest: stable({ companyId, locationId, ids, stock }),
    ledgerDigest: stable({ companyId, ledger }),
  };
}

function stateRevision(companyId: number, draft: DraftPosSaleDetail): string {
  return stable({
    companyId,
    draftId: draft.id,
    ownerId: draft.userId,
    locationId: draft.locationId,
    currencyCode: draft.currencyCode,
    exchangeRate: draft.exchangeRate,
    notes: draft.notes ?? "",
    items: [...draft.items]
      .map((item) => ({
        stockItemId: item.stockItemId,
        quantity: quantity(item.quantity),
        rate: money(item.rate),
        amount: money(item.amount),
      }))
      .sort((left, right) => left.stockItemId - right.stockItemId),
  });
}

function output(companyId: number, draft: DraftPosSaleDetail) {
  const items = [...draft.items]
    .map((item) => ({
      stockItemId: item.stockItemId,
      quantity: quantity(item.quantity),
      rate: money(item.rate),
      amount: money(item.amount),
    }))
    .sort((left, right) => left.stockItemId - right.stockItemId);
  return {
    companyId,
    revision: stateRevision(companyId, draft),
    draftId: draft.id,
    ownerId: draft.userId,
    locationId: draft.locationId,
    items,
    notes: draft.notes ?? "",
    total: money(items.reduce((sum, item) => sum.plus(item.amount), new Decimal(0)).toFixed(2)),
    status: "draft" as const,
  };
}

async function assertDraftMatches(
  tx: DbTransaction,
  companyId: number,
  draftId: number,
  actorId: string,
  request: DraftFields
): Promise<DraftPosSaleDetail> {
  const draft = await getDraftPosSaleByIdTx(tx, draftId);
  if (!draft || draft.userId !== actorId || draft.locationId !== request.locationId) {
    throw new Error("HMD POS draft read-back scope mismatch");
  }
  if (draft.currencyCode !== "USD" || draft.exchangeRate !== null || (draft.notes ?? "") !== request.notes) {
    throw new Error("HMD POS draft read-back metadata mismatch");
  }
  const actual = output(companyId, draft);
  const expectedItems = [...request.items]
    .map((item) => ({
      stockItemId: item.stockItemId,
      quantity: quantity(item.quantity),
      rate: money(item.rate),
      amount: money(item.amount),
    }))
    .sort((left, right) => left.stockItemId - right.stockItemId);
  if (!same(actual.items, expectedItems) || actual.total !== money(request.total)) {
    throw new Error("HMD POS draft read-back line mismatch");
  }
  return draft;
}

async function sourceExists(tx: DbTransaction, companyId: number, sourceKey: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: auditLog.id })
    .from(auditLog)
    .where(
      and(
        eq(auditLog.companyId, companyId),
        eq(auditLog.tableName, "hmd_pos_draft"),
        eq(auditLog.recordIdentifier, sourceKey)
      )
    )
    .limit(1);
  return Boolean(row);
}

async function createEffect(context: unknown, actor: Actor, companyId: number, request: DraftCreateRequest) {
  const tx = transaction(context);
  await assertItems(tx, companyId, request.items);
  const sourceKey = `draft:${companyId}:${request.clientReference}`;
  if (await sourceExists(tx, companyId, sourceKey)) throw new Error("HMD POS draft source already used");
  const digests = await impactDigests(
    tx,
    companyId,
    request.locationId,
    request.items.map((item) => item.stockItemId)
  );
  return {
    companyId,
    revision: stable({ companyId, ownerId: actor.employeeId, sourceKey, request }),
    sourceKey,
    ownerId: actor.employeeId,
    locationId: request.locationId,
    items: request.items,
    notes: request.notes,
    total: request.total,
    status: "draft",
    ...digests,
  };
}

async function updateEffect(
  context: unknown,
  actor: Actor,
  companyId: number,
  request: DraftUpdateRequest,
  lock = false
) {
  const tx = transaction(context);
  const draft = await getDraftPosSaleByIdTx(tx, request.draftId, lock);
  assertOwnedDraft(draft, actor, request);
  if (stateRevision(companyId, draft) !== request.expectedRevision) throw new Error("HMD POS draft revision changed");
  const current = output(companyId, draft);
  const requestedItems = [...request.items]
    .map((item) => ({
      stockItemId: item.stockItemId,
      quantity: quantity(item.quantity),
      rate: money(item.rate),
      amount: money(item.amount),
    }))
    .sort((left, right) => left.stockItemId - right.stockItemId);
  if (
    current.locationId === request.locationId &&
    current.notes === request.notes &&
    current.total === money(request.total) &&
    same(current.items, requestedItems)
  ) {
    throw new Error("HMD POS draft already matches");
  }
  await assertItems(tx, companyId, request.items);
  const ids = [...draft.items.map((item) => item.stockItemId), ...request.items.map((item) => item.stockItemId)];
  const digests = await impactDigests(tx, companyId, request.locationId, ids);
  return {
    companyId,
    revision: request.expectedRevision,
    sourceKey: `draft-edit:${companyId}:${request.draftId}:${request.expectedRevision}`,
    draftId: request.draftId,
    ownerId: actor.employeeId,
    locationId: request.locationId,
    items: request.items,
    notes: request.notes,
    total: request.total,
    status: "draft",
    ...digests,
  };
}

async function deleteEffect(
  context: unknown,
  actor: Actor,
  companyId: number,
  request: DraftDeleteRequest,
  lock = false
) {
  const tx = transaction(context);
  const draft = await getDraftPosSaleByIdTx(tx, request.draftId, lock);
  assertOwnedDraft(draft, actor, request);
  if (stateRevision(companyId, draft) !== request.expectedRevision) throw new Error("HMD POS draft revision changed");
  const digests = await impactDigests(
    tx,
    companyId,
    request.locationId,
    draft.items.map((item) => item.stockItemId)
  );
  return {
    companyId,
    revision: request.expectedRevision,
    sourceKey: `draft-delete:${companyId}:${request.draftId}:${request.expectedRevision}`,
    draftId: request.draftId,
    locationId: request.locationId,
    ownerId: actor.employeeId,
    before: "draft",
    after: "deleted",
    ...digests,
  };
}

async function lockSource(context: unknown, sourceKey: string): Promise<void> {
  await client(context).query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [sourceKey]);
}

async function audit(
  tx: DbTransaction,
  actor: Actor,
  companyId: number,
  {
    action,
    draftId,
    sourceKey,
    effect,
    reason,
  }: { action: "create" | "update" | "delete"; draftId: number; sourceKey: string; effect: unknown; reason?: string }
) {
  await writeAuditEvent(
    {
      userId: actor.employeeId,
      username: "hmd-connector",
      companyId,
      action,
      tableName: "hmd_pos_draft",
      recordId: draftId,
      recordIdentifier: sourceKey,
      reason,
      changes: { approvedEffect: { new: effect } },
    },
    tx
  );
}

export function createHmdPosDraftBindings(input: { erpCommit: string }): readonly RemainingBinding<unknown>[] {
  if (!/^[a-f0-9]{40}$/.test(input.erpCommit)) throw new Error("Invalid HMD ERP revision");
  const review = input.erpCommit.slice(0, 12);
  return [posDraftBinding(review), draftCreateBinding(review), draftUpdateBinding(review), draftDeleteBinding(review)];
}

function assertOwnedDraft(
  draft: DraftPosSaleDetail | null | undefined,
  actor: Actor,
  request: { locationId: number }
): asserts draft is DraftPosSaleDetail {
  if (
    !draft ||
    draft.userId !== actor.employeeId ||
    draft.locationId !== request.locationId ||
    draft.currencyCode !== "USD" ||
    draft.exchangeRate !== null
  ) {
    throw new Error("HMD POS draft unavailable");
  }
}

function draftDeleteBinding(review: string) {
  return Object.freeze({
    key: "draft_delete" as const,
    reviewId: `erp-pos-draft-delete-${review}`,
    authorize: (context: unknown, actor: Actor, companyId: number, request: DraftDeleteRequest) =>
      authorizePosDraft(context, actor, companyId, request.locationId, "delete"),
    async plan(context: unknown, actor: Actor, companyId: number, request: DraftDeleteRequest) {
      return { status: "ready" as const, effect: await deleteEffect(context, actor, companyId, request) };
    },
    async applyTx(context: unknown, actor: Actor, companyId: number, plan: RemainingPlan, _idempotencyKey: string) {
      const request = plan.request as DraftDeleteRequest;
      if (!(await authorizePosDraft(context, actor, companyId, request.locationId, "delete")))
        throw new Error("HMD access revoked");
      await lockSource(context, `hmd-pos-draft:${companyId}:${request.draftId}`);
      const tx = transaction(context);
      const effect = await deleteEffect(context, actor, companyId, request, true);
      if (!same(effect, plan.effect)) throw new Error("HMD approved POS draft plan changed");
      const locked = await getDraftPosSaleByIdTx(tx, request.draftId);
      if (!locked) throw new Error("HMD POS draft unavailable");
      const itemIds = locked.items.map((item) => item.stockItemId);
      await deleteDraftPosSaleTx(tx, request.draftId);
      if (await getDraftPosSaleByIdTx(tx, request.draftId))
        throw new Error("HMD POS draft deletion read-back mismatch");
      const after = await impactDigests(tx, companyId, request.locationId, itemIds);
      if (after.stockDigest !== effect.stockDigest || after.ledgerDigest !== effect.ledgerDigest) {
        throw new Error("HMD POS draft changed stock or ledger state");
      }
      await audit(tx, actor, companyId, {
        action: "delete",
        draftId: request.draftId,
        sourceKey: effect.sourceKey as string,
        effect,
        reason: request.reason,
      });
      return { receiptId: `pos-draft-delete-${request.draftId}`, effect };
    },
  });
}

function draftUpdateBinding(review: string) {
  return Object.freeze({
    key: "draft_update" as const,
    reviewId: `erp-pos-draft-update-${review}`,
    authorize: (context: unknown, actor: Actor, companyId: number, request: DraftUpdateRequest) =>
      authorizePosDraft(context, actor, companyId, request.locationId, "edit"),
    async plan(context: unknown, actor: Actor, companyId: number, request: DraftUpdateRequest) {
      return { status: "ready" as const, effect: await updateEffect(context, actor, companyId, request) };
    },
    async applyTx(context: unknown, actor: Actor, companyId: number, plan: RemainingPlan, _idempotencyKey: string) {
      const request = plan.request as DraftUpdateRequest;
      if (!(await authorizePosDraft(context, actor, companyId, request.locationId, "edit")))
        throw new Error("HMD access revoked");
      await lockSource(context, `hmd-pos-draft:${companyId}:${request.draftId}`);
      const tx = transaction(context);
      const effect = await updateEffect(context, actor, companyId, request, true);
      if (!same(effect, plan.effect)) throw new Error("HMD approved POS draft plan changed");
      // The approved digest covers the draft's old items too: one may be taken off by this edit.
      const previous = await getDraftPosSaleByIdTx(tx, request.draftId);
      await updateDraftPosSaleTx(
        tx,
        request.draftId,
        { locationId: request.locationId, notes: request.notes, currencyCode: "USD", exchangeRate: null },
        request.items
      );
      await assertDraftMatches(tx, companyId, request.draftId, actor.employeeId, request);
      const touched = [...(previous?.items ?? []), ...request.items].map((item) => item.stockItemId);
      const after = await impactDigests(tx, companyId, request.locationId, touched);
      if (after.stockDigest !== effect.stockDigest || after.ledgerDigest !== effect.ledgerDigest) {
        throw new Error("HMD POS draft changed stock or ledger state");
      }
      await audit(tx, actor, companyId, {
        action: "update",
        draftId: request.draftId,
        sourceKey: effect.sourceKey as string,
        effect,
      });
      return { receiptId: `pos-draft-update-${request.draftId}`, effect };
    },
  });
}

function draftCreateBinding(review: string) {
  return Object.freeze({
    key: "draft_create" as const,
    reviewId: `erp-pos-draft-create-${review}`,
    authorize: (context: unknown, actor: Actor, companyId: number, request: DraftCreateRequest) =>
      authorizePosDraft(context, actor, companyId, request.locationId, "create"),
    async plan(context: unknown, actor: Actor, companyId: number, request: DraftCreateRequest) {
      return { status: "ready" as const, effect: await createEffect(context, actor, companyId, request) };
    },
    async applyTx(context: unknown, actor: Actor, companyId: number, plan: RemainingPlan, _idempotencyKey: string) {
      const request = plan.request as DraftCreateRequest;
      if (!(await authorizePosDraft(context, actor, companyId, request.locationId, "create")))
        throw new Error("HMD access revoked");
      const tx = transaction(context);
      const sourceKey = `draft:${companyId}:${request.clientReference}`;
      await lockSource(context, sourceKey);
      const effect = await createEffect(context, actor, companyId, request);
      if (!same(effect, plan.effect)) throw new Error("HMD approved POS draft plan changed");
      const draft = await createDraftPosSaleTx(
        tx,
        {
          userId: actor.employeeId,
          locationId: request.locationId,
          paymentAccountType: null,
          paymentAccountId: null,
          isCreditSale: false,
          notes: request.notes,
          currencyCode: "USD",
          exchangeRate: null,
        },
        request.items
      );
      await assertDraftMatches(tx, companyId, draft.id, actor.employeeId, request);
      const after = await impactDigests(
        tx,
        companyId,
        request.locationId,
        request.items.map((item) => item.stockItemId)
      );
      if (after.stockDigest !== effect.stockDigest || after.ledgerDigest !== effect.ledgerDigest) {
        throw new Error("HMD POS draft changed stock or ledger state");
      }
      await audit(tx, actor, companyId, { action: "create", draftId: draft.id, sourceKey, effect });
      return { receiptId: `pos-draft-create-${draft.id}`, effect };
    },
  });
}

function posDraftBinding(review: string) {
  return Object.freeze({
    key: "pos_draft" as const,
    reviewId: `erp-pos-draft-read-${review}`,
    authorize: (context: unknown, actor: Actor, companyId: number, request: DraftReadRequest) =>
      authorizePosDraft(context, actor, companyId, request.locationId, "view"),
    async read(context: unknown, actor: Actor, companyId: number, request: DraftReadRequest) {
      const draft = await getDraftPosSaleByIdTx(transaction(context), request.draftId);
      assertOwnedDraft(draft, actor, request);
      return output(companyId, draft);
    },
  });
}

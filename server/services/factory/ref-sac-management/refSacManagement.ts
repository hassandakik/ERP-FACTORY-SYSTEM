import { and, asc, count, desc, eq, isNull, sum } from "drizzle-orm";
import { auditLog, factoryMasterBales, factoryRefSacs } from "@shared/schema";
import {
  decimalUnits, formatDecimalUnits, refSacBatchTotals, REF_SAC_CURRENCY,
  type RefSacGenerate, type RefSacPage, type RefSacPrice, type RefSacReceipt, type RefSacVoid,
} from "@shared/factoryRefSacContracts";
import { db, type DbTransaction } from "../../../db";
import { HttpError } from "../../../lib/httpError";
import { writeAuditEvent } from "../../audit/auditService";
import type { ActiveCompanyPermissionContext } from "../../security/activeCompanyPermissionContext";
import { assertMasterBaleAccess } from "../masterBaleManagement";
import { decodeRefSacReceipt, refSacGenerationDigest, refSacGenerationRecordKey } from "./refSacGenerationReceipt";

const m = factoryMasterBales;
const s = factoryRefSacs;
const PAGE_SIZE = 50;

function parentScope(ctx: ActiveCompanyPermissionContext, id: number) {
  return and(eq(m.companyId, ctx.companyId), eq(m.id, id),
    ctx.assignedLocationId ? eq(m.locationId, ctx.assignedLocationId) : undefined);
}

function childScope(ctx: ActiveCompanyPermissionContext, id: number) {
  return and(eq(s.companyId, ctx.companyId), eq(s.masterBaleId, id));
}

async function readMaster(tx: DbTransaction, ctx: ActiveCompanyPermissionContext, id: number, lock = false) {
  const query = tx.select({ id: m.id, referenceNumber: m.referenceNumber, originalWeightKg: m.originalWeightKg })
    .from(m).where(parentScope(ctx, id));
  const [master] = await (lock ? query.for("update") : query);
  if (!master) throw new HttpError(404, "Master bale not found.");
  return master;
}

async function balances(tx: DbTransaction, ctx: ActiveCompanyPermissionContext, master: Awaited<ReturnType<typeof readMaster>>) {
  const groups = await tx.select({ currencyCode: s.currencyCode, soldSaleId: s.soldSaleId, weightKg: sum(s.weightKg),
    sellingValue: sum(s.sellingPrice), availableCount: count(s.id) })
    .from(s).where(and(childScope(ctx, master.id), isNull(s.voidedAt)))
    .groupBy(s.currencyCode, s.soldSaleId).orderBy(asc(s.currencyCode));
  let allocated = 0n;
  let availableCount = 0;
  let soldCount = 0;
  for (const group of groups) {
    allocated += decimalUnits(group.weightKg ?? "0", 3);
    if (group.soldSaleId == null) availableCount += group.availableCount;
    else soldCount += group.availableCount;
  }
  return {
    allocatedWeightKg: formatDecimalUnits(allocated, 3),
    remainingWeightKg: formatDecimalUnits(decimalUnits(master.originalWeightKg, 3) - allocated, 3),
    availableCount, soldCount,
    availableValue: groups.filter((group) => group.soldSaleId == null).map((group) => ({
      currencyCode: group.currencyCode,
      sellingValue: formatDecimalUnits(decimalUnits(group.sellingValue ?? "0", 2), 2),
    })),
  };
}

export async function listRefSacs(ctx: ActiveCompanyPermissionContext, masterId: number, page: number): Promise<RefSacPage> {
  return db.transaction(async (tx) => {
    const master = await readMaster(tx, ctx, masterId);
    const balance = await balances(tx, ctx, master);
    const rows = await tx.select({
      id: s.id, referenceNumber: s.referenceNumber, weightKg: s.weightKg,
      sellingPrice: s.sellingPrice, currencyCode: s.currencyCode, createdAt: s.createdAt, voidedAt: s.voidedAt, soldSaleId: s.soldSaleId,
    }).from(s).where(childScope(ctx, masterId)).orderBy(desc(s.id))
      .limit(PAGE_SIZE + 1).offset((page - 1) * PAGE_SIZE);
    return {
      master, ...balance, page, hasMore: rows.length > PAGE_SIZE, canManage: !ctx.posViewOnly,
      rows: rows.slice(0, PAGE_SIZE).map((row) => ({
        ...row, createdAt: row.createdAt.toISOString(), voidedAt: row.voidedAt?.toISOString() ?? null,
      })),
    };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

export async function generateRefSacs(ctx: ActiveCompanyPermissionContext, masterId: number, input: RefSacGenerate, username: string): Promise<RefSacReceipt> {
  assertMasterBaleAccess(ctx, input.expectedCompanyId, true);
  return db.transaction(async (tx) => {
    // All writers acquire the scoped parent first. The audit receipt is written
    // in this same transaction; retries after a lost response cannot allocate twice.
    const master = await readMaster(tx, ctx, masterId, true);
    const key = refSacGenerationRecordKey(masterId, input.requestId);
    const digest = refSacGenerationDigest(input.sacks);
    const [existing] = await tx.select({ changes: auditLog.changes }).from(auditLog)
      .where(and(eq(auditLog.companyId, ctx.companyId), eq(auditLog.tableName, "factory_ref_sacs"),
        eq(auditLog.action, "create"), eq(auditLog.recordIdentifier, key)))
      .orderBy(desc(auditLog.id)).limit(1);
    if (existing) return decodeRefSacReceipt(existing.changes, digest);

    const balance = await balances(tx, ctx, master);
    const totals = refSacBatchTotals(input.sacks);
    if (decimalUnits(totals.weightKg, 3) > decimalUnits(balance.remainingWeightKg, 3)) {
      throw new HttpError(409, "The requested sacks exceed the remaining " + balance.remainingWeightKg + " kg. Refresh and adjust the batch.");
    }
    const created = await tx.insert(s).values(input.sacks.map((draft) => ({
      companyId: ctx.companyId, masterBaleId: masterId, weightKg: draft.weightKg,
      sellingPrice: draft.sellingPrice, currencyCode: REF_SAC_CURRENCY, createdBy: ctx.userId,
    }))).returning({ id: s.id, referenceNumber: s.referenceNumber, weightKg: s.weightKg,
      sellingPrice: s.sellingPrice, currencyCode: s.currencyCode });
    if (created.length !== input.sacks.length) throw new Error("Incomplete REF SAC generation");
    await writeAuditEvent({
      action: "create", userId: ctx.userId, username, companyId: ctx.companyId,
      tableName: "factory_ref_sacs", recordId: created[0].id, recordIdentifier: key,
      changes: {
        masterBaleId: { new: masterId }, requestDigest: { new: digest },
        items: { new: created }, allocatedWeightKg: { new: totals.weightKg },
      },
    }, tx);
    return { references: created.map((row) => row.referenceNumber), createdCount: created.length, replayed: false };
  });
}

async function lockSack(tx: DbTransaction, ctx: ActiveCompanyPermissionContext, masterId: number, sackId: number) {
  await readMaster(tx, ctx, masterId, true);
  const [row] = await tx.select({
    id: s.id, referenceNumber: s.referenceNumber, weightKg: s.weightKg,
    sellingPrice: s.sellingPrice, currencyCode: s.currencyCode, createdAt: s.createdAt, voidedAt: s.voidedAt, soldSaleId: s.soldSaleId,
  }).from(s).where(and(childScope(ctx, masterId), eq(s.id, sackId))).for("update");
  if (!row) throw new HttpError(404, "REF SAC not found.");
  return row;
}

export async function updateRefSacPrice(ctx: ActiveCompanyPermissionContext, masterId: number, sackId: number, input: RefSacPrice, username: string) {
  assertMasterBaleAccess(ctx, input.expectedCompanyId, true);
  return db.transaction(async (tx) => {
    const row = await lockSack(tx, ctx, masterId, sackId);
    if (row.voidedAt || row.soldSaleId != null) throw new HttpError(409, "A sold or voided REF SAC cannot be edited.");
    const desired = decimalUnits(input.sellingPrice, 2);
    const current = decimalUnits(row.sellingPrice, 2);
    if (current === desired) return { referenceNumber: row.referenceNumber };
    if (current !== decimalUnits(input.expectedSellingPrice, 2)) {
      throw new HttpError(409, "The selling price has changed. Refresh before editing again.");
    }
    await tx.update(s).set({ sellingPrice: input.sellingPrice })
      .where(and(childScope(ctx, masterId), eq(s.id, sackId), isNull(s.voidedAt), isNull(s.soldSaleId)));
    await writeAuditEvent({
      action: "update", userId: ctx.userId, username, companyId: ctx.companyId,
      tableName: "factory_ref_sacs", recordId: sackId, recordIdentifier: row.referenceNumber,
      changes: { sellingPrice: { old: row.sellingPrice, new: formatDecimalUnits(desired, 2) } },
    }, tx);
    return { referenceNumber: row.referenceNumber };
  });
}

export async function voidRefSac(ctx: ActiveCompanyPermissionContext, masterId: number, sackId: number, input: RefSacVoid, username: string) {
  assertMasterBaleAccess(ctx, input.expectedCompanyId, true);
  return db.transaction(async (tx) => {
    const row = await lockSack(tx, ctx, masterId, sackId);
    if (row.soldSaleId != null) throw new HttpError(409, "Reverse the POS sale before voiding this REF SAC.");
    if (row.voidedAt) return { referenceNumber: row.referenceNumber };
    // Never date a void before the database-generated creation timestamp, even
    // if the application clock is slightly behind PostgreSQL.
    // The extra millisecond covers PostgreSQL's sub-millisecond precision.
    const voidedAt = new Date(Math.max(Date.now(), row.createdAt.getTime() + 1));
    const [updated] = await tx.update(s).set({ voidedAt, voidedBy: ctx.userId })
      .where(and(childScope(ctx, masterId), eq(s.id, sackId), isNull(s.voidedAt), isNull(s.soldSaleId)))
      .returning({ voidedAt: s.voidedAt });
    if (!updated) throw new HttpError(409, "REF SAC status changed. Refresh and retry.");
    await writeAuditEvent({
      action: "void", userId: ctx.userId, username, companyId: ctx.companyId,
      tableName: "factory_ref_sacs", recordId: sackId, recordIdentifier: row.referenceNumber,
      reason: input.reason, changes: {
        voidedAt: { old: null, new: updated.voidedAt }, returnedWeightKg: { new: row.weightKg },
        masterBaleId: { new: masterId },
      },
    }, tx);
    return { referenceNumber: row.referenceNumber };
  });
}

import { isRoleIn, READ_ONLY_ROLES } from "@shared/roleGroups";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import {
  factoryBaleProducts,
  factoryMasterBales,
  factoryPosSaleItems,
  factoryRefSacs,
  locations,
} from "@shared/schema";
import { exactRefSacPosPrice, refSacPosLookupResponse, type RefSacPosLookup } from "@shared/factoryRefSacPos";
import { db, type DbTransaction } from "../../db";
import { HttpError } from "../../lib/httpError";
import { pinnedDbClient } from "../../lib/pinnedDbClient";
import { pcLocalMode } from "../../offline/pcLocal/pcLocalMode";
import type { ActiveCompanyPermissionContext } from "../security/activeCompanyPermissionContext";
import { writeAuditEvent } from "../audit/auditService";
import { assertRefSacLabelReferencesUnambiguous } from "./shared/refSacLabelCollision";

const m = factoryMasterBales;
const s = factoryRefSacs;
const p = factoryBaleProducts;

export function assertRefSacOnline() {
  if (pcLocalMode() || process.env.FACTORY_EDGE_MODE === "lan" || pinnedDbClient()) {
    throw new HttpError(409, "REF SAC sales and reversals require the online factory database.");
  }
}

export function assertRefSacPosScope(ctx: ActiveCompanyPermissionContext, companyId: unknown, locationId: unknown) {
  assertRefSacOnline();
  if (ctx.posViewOnly || isRoleIn(READ_ONLY_ROLES, ctx.role)) {
    throw new HttpError(403, "This account cannot sell REF SACs.");
  }
  if (Number(companyId) !== ctx.companyId) throw new HttpError(409, "Factory company changed. Reload the POS.");
  const location = Number(locationId);
  if (
    !Number.isSafeInteger(location) ||
    location <= 0 ||
    (ctx.assignedLocationId && ctx.assignedLocationId !== location)
  ) {
    throw new HttpError(403, "Select an authorized factory location.");
  }
  return location;
}

async function readRows(tx: DbTransaction, companyId: number, locationId: number, refs: string[]) {
  return tx
    .select({
      id: s.id,
      masterBaleId: s.masterBaleId,
      referenceNumber: s.referenceNumber,
      productId: m.productId,
      productName: p.name,
      articleCode: p.articleCode,
      productCode: p.code,
      weightKg: s.weightKg,
      sellingPrice: s.sellingPrice,
      currencyCode: s.currencyCode,
      soldSaleId: s.soldSaleId,
      voidedAt: s.voidedAt,
    })
    .from(s)
    .innerJoin(m, and(eq(m.companyId, s.companyId), eq(m.id, s.masterBaleId)))
    .innerJoin(p, and(eq(p.companyId, m.companyId), eq(p.id, m.productId)))
    .innerJoin(locations, and(eq(locations.companyId, m.companyId), eq(locations.id, m.locationId)))
    .where(
      and(
        eq(s.companyId, companyId),
        eq(m.locationId, locationId),
        eq(locations.active, true),
        isNull(locations.deletedAt),
        inArray(s.referenceNumber, refs)
      )
    );
}

type PosRow = Awaited<ReturnType<typeof readRows>>[number];

function assertAvailable(row: PosRow | undefined, reference: string): asserts row is PosRow {
  if (!row) throw new HttpError(404, "REF SAC not found at the selected location: " + reference);
  if (row.voidedAt) throw new HttpError(409, "REF SAC has been voided: " + reference);
  if (row.soldSaleId != null) throw new HttpError(409, "REF SAC is already sold: " + reference);
  if (row.currencyCode !== "USD" || exactRefSacPosPrice(row.sellingPrice) === null) {
    throw new HttpError(409, "REF SAC price is not supported in Factory POS: " + reference);
  }
}

export async function lookupRefSacForPos(
  ctx: ActiveCompanyPermissionContext,
  companyId: number,
  locationId: number,
  reference: string
): Promise<RefSacPosLookup> {
  const location = assertRefSacPosScope(ctx, companyId, locationId);
  return db.transaction(
    async (tx) => {
      await assertRefSacLabelReferencesUnambiguous(tx, ctx.companyId, [reference]);
      const [row] = await readRows(tx, ctx.companyId, location, [reference]);
      assertAvailable(row, reference);
      return refSacPosLookupResponse.parse({
        companyId: ctx.companyId,
        locationId: location,
        referenceNumber: row.referenceNumber,
        productId: row.productId,
        productName: row.productName,
        articleCode: row.articleCode || row.productCode,
        weightKg: row.weightKg,
        sellingPrice: row.sellingPrice,
        currencyCode: row.currencyCode,
      });
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  );
}

async function lockParents(tx: DbTransaction, companyId: number, ids: number[]) {
  const uniqueIds = [...new Set(ids)].sort((a, b) => a - b);
  if (!uniqueIds.length) return;
  const locked = await tx
    .select({ id: m.id })
    .from(m)
    .where(and(eq(m.companyId, companyId), inArray(m.id, uniqueIds)))
    .orderBy(asc(m.id))
    .for("update");
  if (locked.length !== uniqueIds.length) throw new HttpError(409, "REF SAC parent stock changed.");
}

export async function lockRefSacsForSaleTx(
  tx: DbTransaction,
  ctx: ActiveCompanyPermissionContext,
  location: number,
  refs: string[],
  items: readonly { refSacReference?: string; productId?: unknown; unitPrice?: unknown }[]
): Promise<Map<string, PosRow>> {
  if (!refs.length) return new Map();
  const candidates = await readRows(tx, ctx.companyId, location, refs);
  if (candidates.length !== refs.length)
    throw new HttpError(404, "One or more REF SACs are not at the selected location.");
  await lockParents(
    tx,
    ctx.companyId,
    candidates.map((row) => row.masterBaleId)
  );
  const fresh = await readRows(tx, ctx.companyId, location, refs);
  await assertRefSacLabelReferencesUnambiguous(tx, ctx.companyId, refs);
  const result = new Map<string, PosRow>();
  for (const item of items) {
    if (item.refSacReference === undefined) continue;
    const row = fresh.find((record) => record.referenceNumber === item.refSacReference);
    assertAvailable(row, item.refSacReference);
    if (
      Number(item.productId) !== row.productId ||
      exactRefSacPosPrice(item.unitPrice) !== exactRefSacPosPrice(row.sellingPrice)
    ) {
      throw new HttpError(409, "REF SAC product or price changed. Remove and rescan " + row.referenceNumber);
    }
    result.set(row.referenceNumber, row);
  }
  return result;
}

export async function claimRefSacForSaleTx(tx: DbTransaction, companyId: number, saleId: number, row: PosRow) {
  const [changed] = await tx
    .update(s)
    .set({ soldSaleId: saleId })
    .where(and(eq(s.companyId, companyId), eq(s.id, row.id), isNull(s.soldSaleId), isNull(s.voidedAt)))
    .returning({ id: s.id });
  if (!changed) throw new HttpError(409, "REF SAC is no longer available: " + row.referenceNumber);
}

export async function lockRefSacSaleReversalTx(tx: DbTransaction, companyId: number, saleId: number) {
  const items = await tx
    .select({
      reference: factoryPosSaleItems.refSacReference,
      productId: factoryPosSaleItems.productId,
      quantity: factoryPosSaleItems.quantity,
    })
    .from(factoryPosSaleItems)
    .where(and(eq(factoryPosSaleItems.companyId, companyId), eq(factoryPosSaleItems.saleId, saleId)));
  const expected = items.flatMap((row) => (row.reference ? [row.reference] : []));
  if (!expected.length || new Set(expected).size !== expected.length) {
    throw new HttpError(409, "REF SAC sale history is incomplete. Do not reverse by guessing stock.");
  }
  const candidates = await tx
    .select({ masterId: s.masterBaleId })
    .from(s)
    .where(and(eq(s.companyId, companyId), eq(s.soldSaleId, saleId)));
  await lockParents(
    tx,
    companyId,
    candidates.map((row) => row.masterId)
  );
  const actual = await tx
    .select({ id: s.id, reference: s.referenceNumber })
    .from(s)
    .where(and(eq(s.companyId, companyId), eq(s.soldSaleId, saleId), isNull(s.voidedAt)));
  if (actual.length !== expected.length || actual.some((row) => !expected.includes(row.reference))) {
    throw new HttpError(409, "REF SAC sale links do not match the recorded stock. No sale was reversed.");
  }
  const ordinaryBaleCount = items
    .filter((item) => !item.reference && item.productId != null)
    .reduce((total, item) => total + item.quantity, 0);
  return { sacks: actual, ordinaryBaleCount };
}

export async function releaseRefSacSaleTx(
  tx: DbTransaction,
  ctx: ActiveCompanyPermissionContext,
  saleId: number,
  rows: Awaited<ReturnType<typeof lockRefSacSaleReversalTx>>["sacks"],
  username: string
) {
  const changed = await tx
    .update(s)
    .set({ soldSaleId: null })
    .where(
      and(
        eq(s.companyId, ctx.companyId),
        eq(s.soldSaleId, saleId),
        inArray(
          s.id,
          rows.map((row) => row.id)
        )
      )
    )
    .returning({ reference: s.referenceNumber });
  if (changed.length !== rows.length) throw new HttpError(409, "REF SAC sale links changed during reversal.");
  await writeAuditEvent(
    {
      action: "reverse",
      userId: ctx.userId,
      username,
      companyId: ctx.companyId,
      tableName: "factory_pos_sales",
      recordId: saleId,
      recordIdentifier: "REF SAC reversal " + saleId,
      changes: { releasedReferences: { new: changed.map((row) => row.reference) }, saleId: { old: saleId, new: null } },
    },
    tx
  );
}

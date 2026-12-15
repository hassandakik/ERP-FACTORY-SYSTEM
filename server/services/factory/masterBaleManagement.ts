import Decimal from "decimal.js";
import { and, asc, count, desc, eq, gte, ilike, isNull, lte, or, sum, type SQL } from "drizzle-orm";
import { factoryBaleProducts, factoryMasterBales, factoryRefSacs, locations } from "@shared/schema";
import type {
  MasterBaleCreate,
  MasterBaleEdit,
  MasterBaleListFilters,
  MasterBalePage,
  MasterBaleOptions,
} from "@shared/factoryMasterBaleContracts";
import { db } from "../../db";
import { HttpError } from "../../lib/httpError";
import { writeAuditEvent } from "../audit/auditService";
import type { ActiveCompanyPermissionContext } from "../security/activeCompanyPermissionContext";
import { PRIVILEGED_ROLES } from "../../lib/privilegedRoles";

const m = factoryMasterBales;
const p = factoryBaleProducts;
const l = locations;
const s = factoryRefSacs;
const PAGE_SIZE = 50;
const roles = new Set<string>(PRIVILEGED_ROLES);

export function assertMasterBaleAccess(ctx: ActiveCompanyPermissionContext, expectedCompanyId: number, write = false) {
  if (ctx.companyId !== expectedCompanyId) throw new HttpError(409, "Factory company changed. Reload this page.");
  if (!roles.has(ctx.role) || (write && ctx.posViewOnly)) {
    throw new HttpError(403, "You do not have permission to manage master bales.");
  }
}

function locationScope(ctx: ActiveCompanyPermissionContext) {
  return ctx.assignedLocationId ? eq(m.locationId, ctx.assignedLocationId) : undefined;
}

function assertLocation(ctx: ActiveCompanyPermissionContext, locationId: number) {
  if (ctx.assignedLocationId && ctx.assignedLocationId !== locationId) {
    throw new HttpError(403, "This location is outside your assigned factory location.");
  }
}

export async function listMasterBaleOptions(ctx: ActiveCompanyPermissionContext): Promise<MasterBaleOptions> {
  const [products, locationRows] = await Promise.all([
    db
      .select({ id: p.id, name: p.name, code: p.code })
      .from(p)
      .where(and(eq(p.companyId, ctx.companyId), eq(p.active, true), isNull(p.deletedAt)))
      .orderBy(asc(p.name), asc(p.id)),
    db
      .select({ id: l.id, name: l.name })
      .from(l)
      .where(
        and(
          eq(l.companyId, ctx.companyId),
          eq(l.active, true),
          isNull(l.deletedAt),
          ctx.assignedLocationId ? eq(l.id, ctx.assignedLocationId) : undefined
        )
      )
      .orderBy(asc(l.name), asc(l.id)),
  ]);
  return { products, locations: locationRows, canManage: !ctx.posViewOnly };
}

/** Company, assigned-location and toolbar predicates shared by the list, its rules and its facets. */
export function masterBaleListTerms(ctx: ActiveCompanyPermissionContext, filters: MasterBaleListFilters): SQL[] {
  if (filters.locationId) assertLocation(ctx, filters.locationId);
  const terms: (SQL | undefined)[] = [eq(m.companyId, ctx.companyId), locationScope(ctx)];
  if (filters.productId) terms.push(eq(m.productId, filters.productId));
  if (filters.locationId) terms.push(eq(m.locationId, filters.locationId));
  if (filters.from) terms.push(gte(m.businessDate, filters.from));
  if (filters.to) terms.push(lte(m.businessDate, filters.to));
  if (filters.search) {
    const escaped = filters.search.replace(/[\\%_]/g, (value) => "\\" + value);
    const pattern = "%" + escaped + "%";
    terms.push(or(ilike(m.referenceNumber, pattern), ilike(p.name, pattern), ilike(p.code, pattern)));
  }
  return terms.filter((term): term is SQL => term !== undefined);
}

export async function listMasterBales(
  ctx: ActiveCompanyPermissionContext,
  filters: MasterBaleListFilters
): Promise<MasterBalePage> {
  const terms = masterBaleListTerms(ctx, filters);
  const page = filters.page ?? 1;
  const rows = await db
    .select({
      id: m.id,
      referenceNumber: m.referenceNumber,
      productId: m.productId,
      productName: p.name,
      productCode: p.code,
      locationId: m.locationId,
      locationName: l.name,
      originalWeightKg: m.originalWeightKg,
      businessDate: m.businessDate,
      notes: m.notes,
      allocatedWeightKg: sum(s.weightKg),
      sackCount: count(s.id),
    })
    .from(m)
    .innerJoin(p, and(eq(p.id, m.productId), eq(p.companyId, m.companyId)))
    .innerJoin(l, and(eq(l.id, m.locationId), eq(l.companyId, m.companyId)))
    .leftJoin(s, and(eq(s.masterBaleId, m.id), eq(s.companyId, m.companyId), isNull(s.voidedAt)))
    .where(and(...terms))
    .groupBy(m.id, p.id, l.id)
    .orderBy(desc(m.businessDate), desc(m.id))
    .limit(PAGE_SIZE + 1)
    .offset((page - 1) * PAGE_SIZE);
  return {
    page,
    hasMore: rows.length > PAGE_SIZE,
    rows: rows.slice(0, PAGE_SIZE).map((row) => {
      const allocated = new Decimal(row.allocatedWeightKg ?? "0");
      return {
        ...row,
        allocatedWeightKg: allocated.toFixed(3),
        remainingWeightKg: new Decimal(row.originalWeightKg).minus(allocated).toFixed(3),
      };
    }),
  };
}

export async function createMasterBale(ctx: ActiveCompanyPermissionContext, input: MasterBaleCreate, username: string) {
  assertLocation(ctx, input.locationId);
  return db.transaction(async (tx) => {
    // Lock the catalog/location rows while verifying activity, so a concurrent
    // deactivate cannot invalidate the create between validation and insert.
    const [product] = await tx
      .select({ id: p.id })
      .from(p)
      .where(and(eq(p.companyId, ctx.companyId), eq(p.id, input.productId), eq(p.active, true), isNull(p.deletedAt)))
      .for("share");
    if (!product) throw new HttpError(400, "Select an active product from this factory.");
    const [location] = await tx
      .select({ id: l.id })
      .from(l)
      .where(and(eq(l.companyId, ctx.companyId), eq(l.id, input.locationId), eq(l.active, true), isNull(l.deletedAt)))
      .for("share");
    if (!location) throw new HttpError(400, "Select an active location from this factory.");
    const [created] = await tx
      .insert(m)
      .values({
        companyId: ctx.companyId,
        productId: input.productId,
        locationId: input.locationId,
        originalWeightKg: input.originalWeightKg,
        businessDate: input.businessDate,
        notes: input.notes || null,
        createdBy: ctx.userId,
      })
      .returning({
        id: m.id,
        referenceNumber: m.referenceNumber,
        productId: m.productId,
        locationId: m.locationId,
        originalWeightKg: m.originalWeightKg,
        businessDate: m.businessDate,
        notes: m.notes,
      });
    await writeAuditEvent(
      {
        action: "create",
        userId: ctx.userId,
        username,
        companyId: ctx.companyId,
        tableName: "factory_master_bales",
        recordId: created.id,
        recordIdentifier: created.referenceNumber,
        metadata: created,
      },
      tx
    );
    return created;
  });
}

export async function editMasterBale(
  ctx: ActiveCompanyPermissionContext,
  id: number,
  input: MasterBaleEdit,
  username: string
) {
  return db.transaction(async (tx) => {
    const condition = and(eq(m.id, id), eq(m.companyId, ctx.companyId), locationScope(ctx));
    const [before] = await tx
      .select({ referenceNumber: m.referenceNumber, businessDate: m.businessDate, notes: m.notes })
      .from(m)
      .where(condition)
      .for("update");
    if (!before) throw new HttpError(404, "Master bale not found.");
    const [after] = await tx
      .update(m)
      .set({ businessDate: input.businessDate, notes: input.notes || null })
      .where(condition)
      .returning({ id: m.id, referenceNumber: m.referenceNumber, businessDate: m.businessDate, notes: m.notes });
    if (before.businessDate !== after.businessDate || before.notes !== after.notes) {
      await writeAuditEvent(
        {
          action: "update",
          userId: ctx.userId,
          username,
          companyId: ctx.companyId,
          tableName: "factory_master_bales",
          recordId: id,
          recordIdentifier: after.referenceNumber,
          changes: {
            businessDate: { old: before.businessDate, new: after.businessDate },
            notes: { old: before.notes, new: after.notes },
          },
        },
        tx
      );
    }
    return after;
  });
}

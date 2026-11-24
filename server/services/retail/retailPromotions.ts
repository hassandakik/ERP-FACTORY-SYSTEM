/**
 * Retail Wave 2 promotion framework (deliberately small).
 *
 * A promotion is a date-windowed discount on a catalogue scope (`all`, `brand`,
 * `product`, `variant`). Checkout resolves the best active promotion per line and
 * folds it into the line discount snapshot; the sale line keeps the promotion id.
 * There are no coupons, stacking rules or conditions yet.
 */
import { and, eq, or, sql } from "drizzle-orm";
import { retailPromotions } from "@shared/schema";
import type { RetailPromotionMatch } from "./retailPricing";
import { db } from "../../db";

export type RetailPromotionScopeValue = "all" | "brand" | "product" | "variant";
export type RetailPromotionDiscountTypeValue = "percent" | "fixed";

export interface RetailPromotionRow {
  id: number;
  companyId: number;
  name: string;
  scope: string;
  brandId: number | null;
  productId: number | null;
  variantId: number | null;
  discountType: string;
  value: string | number;
  startsAt: Date | null;
  endsAt: Date | null;
  active: boolean;
  priority: number;
}

export interface RetailPromotionInput {
  name: string;
  description?: string | null;
  scope: RetailPromotionScopeValue;
  brandId?: number | null;
  productId?: number | null;
  variantId?: number | null;
  discountType: RetailPromotionDiscountTypeValue;
  value: number;
  startsAt?: Date | string | null;
  endsAt?: Date | string | null;
  active?: boolean;
  priority?: number;
}

function validatedPromotionName(input: RetailPromotionInput): string {
  const name = String(input.name ?? "").trim();
  if (!name) throw new Error("Promotion name is required");
  if (name.length > 160) throw new Error("Promotion name cannot exceed 160 characters");
  return name;
}

function validatedPromotionValue(input: RetailPromotionInput): number {
  const value = Number(input.value);
  if (!Number.isFinite(value) || value <= 0) throw new Error("Promotion value must be greater than zero");
  if (input.discountType === "percent" && value > 100) throw new Error("Promotion percent cannot exceed 100");
  return value;
}

// A brand, product or variant scope needs the id of what it targets.
function assertPromotionScopeTarget(input: RetailPromotionInput): void {
  const scopeId: Record<string, number | null | undefined> = {
    brand: input.brandId,
    product: input.productId,
    variant: input.variantId,
  };
  if (input.scope !== "all" && !scopeId[input.scope]) {
    throw new Error(`Promotion scope '${input.scope}' requires its ${input.scope} id`);
  }
}

function validatedPromotionWindow(input: RetailPromotionInput): { startsAt: Date | null; endsAt: Date | null } {
  const startsAt = input.startsAt ? new Date(input.startsAt) : null;
  const endsAt = input.endsAt ? new Date(input.endsAt) : null;
  if (startsAt && Number.isNaN(startsAt.getTime())) throw new Error("Invalid promotion start date");
  if (endsAt && Number.isNaN(endsAt.getTime())) throw new Error("Invalid promotion end date");
  if (startsAt && endsAt && endsAt.getTime() < startsAt.getTime()) {
    throw new Error("Promotion end date cannot be before its start date");
  }
  return { startsAt, endsAt };
}

export function validateRetailPromotionInput(input: RetailPromotionInput): RetailPromotionInput {
  const name = validatedPromotionName(input);
  if (!["all", "brand", "product", "variant"].includes(input.scope)) throw new Error("Invalid promotion scope");
  if (!["percent", "fixed"].includes(input.discountType)) throw new Error("Invalid promotion discount type");
  const value = validatedPromotionValue(input);
  assertPromotionScopeTarget(input);
  const { startsAt, endsAt } = validatedPromotionWindow(input);
  return {
    ...input,
    name,
    value,
    startsAt,
    endsAt,
    priority: Number.isFinite(Number(input.priority)) ? Number(input.priority) : 0,
    active: input.active !== false,
  };
}

export function isPromotionActiveAt(
  row: Pick<RetailPromotionRow, "active" | "startsAt" | "endsAt">,
  at: Date
): boolean {
  if (!row.active) return false;
  if (row.startsAt && new Date(row.startsAt).getTime() > at.getTime()) return false;
  if (row.endsAt && new Date(row.endsAt).getTime() < at.getTime()) return false;
  return true;
}

export interface RetailPromotionVariantContext {
  variantId: number;
  productId: number;
  brandId: number | null;
}

export function promotionMatchesVariant(
  row: Pick<RetailPromotionRow, "scope" | "brandId" | "productId" | "variantId">,
  context: RetailPromotionVariantContext
): boolean {
  switch (row.scope) {
    case "all":
      return true;
    case "brand":
      return row.brandId !== null && row.brandId === context.brandId;
    case "product":
      return row.productId !== null && row.productId === context.productId;
    case "variant":
      return row.variantId !== null && row.variantId === context.variantId;
    default:
      return false;
  }
}

function perUnitDiscount(row: Pick<RetailPromotionRow, "discountType" | "value">, listUnitPrice: number): number {
  const value = Number(row.value);
  if (!Number.isFinite(value) || value <= 0) return 0;
  const discount = row.discountType === "percent" ? (listUnitPrice * Math.min(value, 100)) / 100 : value;
  return Math.min(Math.max(discount, 0), listUnitPrice);
}

// Ranking order: higher priority, then larger per-unit discount, then newer id.
function outranks(
  row: RetailPromotionRow,
  discount: number,
  best: { row: RetailPromotionRow; discount: number } | null
): boolean {
  return (
    !best ||
    row.priority > best.row.priority ||
    (row.priority === best.row.priority && discount > best.discount) ||
    (row.priority === best.row.priority && discount === best.discount && row.id > best.row.id)
  );
}

/**
 * Picks the best promotion for one line: highest priority first, then the largest
 * per-unit discount, then the newest id. Returns the match the pricing engine needs.
 */
export function bestPromotionForLine(
  rows: RetailPromotionRow[],
  context: RetailPromotionVariantContext,
  listUnitPrice: number,
  at: Date = new Date()
): RetailPromotionMatch | null {
  let best: { row: RetailPromotionRow; discount: number } | null = null;
  for (const row of rows) {
    if (!isPromotionActiveAt(row, at)) continue;
    if (!promotionMatchesVariant(row, context)) continue;
    const discount = perUnitDiscount(row, listUnitPrice);
    if (discount <= 0) continue;
    if (outranks(row, discount, best)) {
      best = { row, discount };
    }
  }
  if (!best) return null;
  return {
    id: best.row.id,
    discountType: best.row.discountType === "percent" ? "percent" : "fixed",
    value: Number(best.row.value),
  };
}

/** All active promotions for a company (promotion sets are small and cached per checkout). */
export async function listActiveRetailPromotions(
  companyId: number,
  at: Date = new Date()
): Promise<RetailPromotionRow[]> {
  const rows = await db
    .select()
    .from(retailPromotions)
    .where(
      and(
        eq(retailPromotions.companyId, companyId),
        eq(retailPromotions.active, true),
        or(sql`${retailPromotions.startsAt} IS NULL`, sql`${retailPromotions.startsAt} <= ${at}`),
        or(sql`${retailPromotions.endsAt} IS NULL`, sql`${retailPromotions.endsAt} >= ${at}`)
      )
    )
    .orderBy(sql`${retailPromotions.priority} DESC`, retailPromotions.id);
  return rows as RetailPromotionRow[];
}

export async function listRetailPromotions(companyId: number): Promise<RetailPromotionRow[]> {
  const rows = await db
    .select()
    .from(retailPromotions)
    .where(eq(retailPromotions.companyId, companyId))
    .orderBy(sql`${retailPromotions.active} DESC`, sql`${retailPromotions.priority} DESC`, retailPromotions.name);
  return rows as RetailPromotionRow[];
}

// Column values written for a validated promotion; ids outside its scope are cleared.
function promotionColumns(clean: RetailPromotionInput) {
  return {
    name: clean.name,
    description: clean.description?.trim() || null,
    scope: clean.scope,
    ...scopedTargetIds(clean),
    discountType: clean.discountType,
    value: String(clean.value),
    startsAt: clean.startsAt ? new Date(clean.startsAt) : null,
    endsAt: clean.endsAt ? new Date(clean.endsAt) : null,
    active: clean.active !== false,
    priority: clean.priority ?? 0,
  };
}

function scopedTargetIds(clean: RetailPromotionInput) {
  return {
    brandId: clean.scope === "brand" ? (clean.brandId ?? null) : null,
    productId: clean.scope === "product" ? (clean.productId ?? null) : null,
    variantId: clean.scope === "variant" ? (clean.variantId ?? null) : null,
  };
}

type StoredPromotion = typeof retailPromotions.$inferSelect;

// The stored promotion with the patch's fields laid over it.
function mergePromotionPatch(existing: StoredPromotion, patch: Partial<RetailPromotionInput>): RetailPromotionInput {
  return {
    name: patch.name ?? existing.name,
    description: patch.description ?? existing.description,
    ...mergedPromotionScope(existing, patch),
    discountType: (patch.discountType ?? existing.discountType) as RetailPromotionDiscountTypeValue,
    value: patch.value ?? Number(existing.value),
    startsAt: patch.startsAt ?? existing.startsAt,
    endsAt: patch.endsAt ?? existing.endsAt,
    active: patch.active ?? existing.active,
    priority: patch.priority ?? existing.priority,
  };
}

function mergedPromotionScope(existing: StoredPromotion, patch: Partial<RetailPromotionInput>) {
  return {
    scope: (patch.scope ?? existing.scope) as RetailPromotionScopeValue,
    brandId: patch.brandId ?? existing.brandId,
    productId: patch.productId ?? existing.productId,
    variantId: patch.variantId ?? existing.variantId,
  };
}

export async function createRetailPromotion(
  companyId: number,
  input: RetailPromotionInput,
  userId: string
): Promise<RetailPromotionRow> {
  const clean = validateRetailPromotionInput(input);
  const [row] = await db
    .insert(retailPromotions)
    .values({
      companyId,
      ...promotionColumns(clean),
      createdBy: userId,
      updatedAt: new Date(),
    })
    .returning();
  return row as RetailPromotionRow;
}

export async function updateRetailPromotion(
  companyId: number,
  promotionId: number,
  patch: Partial<RetailPromotionInput>
): Promise<RetailPromotionRow | null> {
  const [existing] = await db
    .select()
    .from(retailPromotions)
    .where(and(eq(retailPromotions.companyId, companyId), eq(retailPromotions.id, promotionId)))
    .limit(1);
  if (!existing) return null;
  const merged = validateRetailPromotionInput(mergePromotionPatch(existing, patch));
  const [row] = await db
    .update(retailPromotions)
    .set({
      ...promotionColumns(merged),
      updatedAt: new Date(),
    })
    .where(and(eq(retailPromotions.companyId, companyId), eq(retailPromotions.id, promotionId)))
    .returning();
  return (row as RetailPromotionRow) ?? null;
}

export async function deactivateRetailPromotion(companyId: number, promotionId: number): Promise<boolean> {
  const rows = await db
    .update(retailPromotions)
    .set({ active: false, updatedAt: new Date() })
    .where(and(eq(retailPromotions.companyId, companyId), eq(retailPromotions.id, promotionId)))
    .returning({ id: retailPromotions.id });
  return rows.length > 0;
}

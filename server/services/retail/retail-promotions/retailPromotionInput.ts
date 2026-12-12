// Extracted from ./retailPromotions.ts: the promotion input accepted by the
// create and update paths, and its validation and normalization.
export type RetailPromotionScopeValue = "all" | "brand" | "product" | "variant";
export type RetailPromotionDiscountTypeValue = "percent" | "fixed";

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

import { z } from "zod";

const id = z.coerce.number().int().positive().max(2147483647);
const label = z.string().trim().min(1).max(240).optional();
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const d = new Date(s + "T00:00:00Z");
    return Number.isFinite(d.getTime()) && d.toISOString().startsWith(s);
  }, "Invalid calendar date")
  .optional();
const qty = z.coerce
  .number()
  .int()
  .nonnegative()
  .max(Number.MAX_SAFE_INTEGER)
  .optional();
const price = z.coerce.number().finite().nonnegative().max(1e14).optional();
const page = z.coerce.number().int().min(1).max(200).default(50);
export const sackProfitabilityQuerySchema = z
  .strictObject({
    companyId: id.optional(),
    sackId: id.optional(),
    sackIds: z
      .preprocess(
        (v) => (typeof v === "string" ? v.split(",") : v),
        z.array(id).min(1).max(200),
      )
      .optional(),
    supplierId: id.optional(),
    locationId: id.optional(),
    baleType: label,
    baleTypeMissing: z
      .union([z.literal(true), z.literal("true")])
      .transform(() => true)
      .optional(),
    category: label,
    search: label,
    articleCode: label,
    importFrom: day,
    importTo: day,
    offloadFrom: day,
    offloadTo: day,
    minQuantity: qty,
    maxQuantity: qty,
    minPrice: price,
    maxPrice: price,
    offset: z.coerce.number().int().nonnegative().max(2147483647).default(0),
    limit: page,
    itemOffset: z.coerce
      .number()
      .int()
      .nonnegative()
      .max(2147483647)
      .default(0),
    itemLimit: page,
  })
  .refine(
    (f) =>
      !(f.baleType && f.baleTypeMissing) &&
      (!f.importFrom || !f.importTo || f.importFrom <= f.importTo) &&
      (!f.offloadFrom || !f.offloadTo || f.offloadFrom <= f.offloadTo) &&
      (f.minQuantity === undefined ||
        f.maxQuantity === undefined ||
        f.minQuantity <= f.maxQuantity) &&
      (f.minPrice === undefined ||
        f.maxPrice === undefined ||
        f.minPrice <= f.maxPrice),
    "Invalid report filter range",
  );
export type ProfitFilters = z.infer<typeof sackProfitabilityQuerySchema>;
export class SackProfitEvidenceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SackProfitEvidenceError";
  }
}
export function requireEvidence(
  condition: unknown,
  message: string,
): asserts condition {
  if (!condition) throw new SackProfitEvidenceError(message);
}

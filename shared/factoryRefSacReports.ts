import { z } from "zod";
export * from "./factoryRefSacReportMath";

const id = z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(z.number().int().max(2147483647));
export const refSacReportFilters = z.strictObject({
  expectedCompanyId: id,
  locationId: id.optional(),
  categoryId: z.union([z.literal("0").transform(() => 0), id]).optional(),
  customerId: id.optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  search: z.string().trim().max(120).optional(),
  container: z.string().trim().max(100).optional(),
  includeSellPrice: z.enum(["0", "1"]).optional(),
}).refine((v) => !v.from || !v.to || v.from <= v.to, "Invalid sales date range");

export type RefSacReportFilters = z.infer<typeof refSacReportFilters>;

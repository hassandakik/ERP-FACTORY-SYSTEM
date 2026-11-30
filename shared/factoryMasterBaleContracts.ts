import { z } from "zod";

const id = z.number().int().positive().max(2147483647);
const queryId = z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(id);
export const masterBaleWeight = z
  .string()
  .trim()
  .regex(/^\d{1,12}(?:\.\d{1,3})?$/, "Enter kilograms with up to 3 decimal places")
  .refine((value) => /[1-9]/.test(value), "Weight must be greater than zero");
const businessDate = z.iso.date();
const notes = z.string().trim().max(1000).optional();
export const masterBaleCreateBody = z.strictObject({
  expectedCompanyId: id,
  productId: id,
  locationId: id,
  originalWeightKg: masterBaleWeight,
  businessDate,
  notes,
});
export const masterBaleEditBody = z.strictObject({
  expectedCompanyId: id,
  businessDate,
  notes,
});
export const masterBaleOptionsQuery = z.strictObject({ expectedCompanyId: queryId });
export const masterBaleListQuery = z
  .strictObject({
    expectedCompanyId: queryId,
    productId: queryId.optional(),
    locationId: queryId.optional(),
    search: z.string().trim().max(120).optional(),
    from: businessDate.optional(),
    to: businessDate.optional(),
    page: queryId.pipe(z.number().max(100000)).optional(),
  })
  .refine((value) => !value.from || !value.to || value.from <= value.to, "From date must be before to date");

export type MasterBaleCreate = z.infer<typeof masterBaleCreateBody>;
export type MasterBaleEdit = z.infer<typeof masterBaleEditBody>;
export type MasterBaleListFilters = z.infer<typeof masterBaleListQuery>;
export type MasterBaleRow = {
  id: number;
  referenceNumber: string;
  productId: number;
  productName: string;
  productCode: string;
  locationId: number;
  locationName: string;
  originalWeightKg: string;
  allocatedWeightKg: string;
  remainingWeightKg: string;
  sackCount: number;
  businessDate: string;
  notes: string | null;
};
export type MasterBalePage = { rows: MasterBaleRow[]; page: number; hasMore: boolean };
export type MasterBaleOptions = {
  products: { id: number; name: string; code: string }[];
  locations: { id: number; name: string }[];
  canManage: boolean;
};

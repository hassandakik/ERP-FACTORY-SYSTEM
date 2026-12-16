import { z } from "zod";
import { MAX_COLUMN_HEADER_QUERY } from "./columnHeaderFilters";

const id = z.number().int().positive().max(2147483647);
const queryId = z
  .string()
  .regex(/^[1-9]\d{0,9}$/)
  .transform(Number)
  .pipe(id);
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
    // Column rules and facet requests; parsed by masterBaleHeaderContract in the service.
    headerFilters: z.string().max(MAX_COLUMN_HEADER_QUERY).optional(),
    headerField: z.string().max(40).optional(),
    headerSearch: z.string().max(500).optional(),
    headerOffset: z.string().max(7).optional(),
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
/** `matchingRows`/`totalRows` are present only while column rules are active. */
export type MasterBalePage = {
  rows: MasterBaleRow[];
  page: number;
  hasMore: boolean;
  matchingRows?: number;
  totalRows?: number;
};
export type MasterBaleOptions = {
  products: { id: number; name: string; code: string }[];
  locations: { id: number; name: string }[];
  canManage: boolean;
};

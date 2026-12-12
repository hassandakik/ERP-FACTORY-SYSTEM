// Extracted from ./factoryGroundScanRoutes.ts
import { pool } from "../../../db";
import { z } from "zod";
import { emptyBody, emptyQuery, stringIdParams, type RequestSchemas } from "../../../lib/validateRequest";

const locationIdField = z.union([z.string(), z.number()]).nullable().optional();

const optionalText = z.string().nullable().optional();

const optionalNumberLike = z.union([z.number(), z.string()]).nullable().optional();

// client/src/pages/factory/bale-stock-entry/GroundScan.tsx handleScan.
export const createGroundScanInput = {
  query: emptyQuery,
  body: z.strictObject({
    locationId: locationIdField,
    referenceNumber: z.union([z.string(), z.number()]).nullable().optional(),
    articleCode: optionalText,
    productName: optionalText,
    weightKg: optionalNumberLike,
    status: optionalText,
    isInLoadingOrder: z.boolean().nullable().optional(),
  }),
} satisfies RequestSchemas;

// Items are ScannedBale rows migrated from the old localStorage store
// (client/src/pages/factory/groundscan/types.ts); snake_case keys are read as fallbacks.
const bulkGroundScanItem = z.strictObject({
  refCode: optionalText,
  reference_number: optionalText,
  articleCode: optionalText,
  article_code: optionalText,
  productName: optionalText,
  product_name: optionalText,
  weightKg: optionalNumberLike,
  weight_kg: optionalNumberLike,
  status: optionalText,
  isInLoadingOrder: z.boolean().nullable().optional(),
  scannedAt: optionalText,
  dateBaleProduced: z.unknown().optional(), // sent by client/src/pages/factory/bale-stock-entry/GroundScan.tsx (ScannedBale); not used
  workerName: z.unknown().optional(), // sent by client/src/pages/factory/bale-stock-entry/GroundScan.tsx (ScannedBale); not used
});

export const bulkGroundScanInput = {
  query: emptyQuery,
  body: z.strictObject({ locationId: locationIdField, items: z.array(bulkGroundScanItem).nullable().optional() }),
} satisfies RequestSchemas;

export const deleteGroundScanInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

export const clearGroundScanInput = {
  query: z.strictObject({ locationId: z.string().optional() }),
  body: emptyBody,
} satisfies RequestSchemas;

type ScanLocation = { locVal: number | null } | { status: 400 | 404; message: string };

/**
 * Resolve a scan's location against the session company: "all" or empty means
 * no location; anything else must be one of this company's locations, so a scan
 * row can never carry another company's location id.
 */
export async function resolveScanLocation(companyId: string | number, locationId: unknown): Promise<ScanLocation> {
  if (locationId === undefined || locationId === null || locationId === "" || locationId === "all") {
    return { locVal: null };
  }
  const locVal = Number(locationId);
  if (!Number.isInteger(locVal) || locVal <= 0) return { status: 400, message: "Invalid locationId" };
  const found = await pool.query(`SELECT 1 FROM locations WHERE id = $1 AND company_id = $2`, [locVal, companyId]);
  if (!found.rowCount) return { status: 404, message: "Location not found" };
  return { locVal };
}

// Extracted from ./factoryDailyScanRoutes.ts
import { z } from "zod";
import { emptyBody, emptyQuery, stringIdParams, type RequestSchemas } from "../../../lib/validateRequest";

// client/src/pages/factory/bale-stock-entry/useDailyScanState.ts sends { scanDate, referenceNumber };
// useFactoryPriorityScanState.ts sends { referenceNumber }.
export const createDailyScanInput = {
  query: emptyQuery,
  body: z.strictObject({
    scanDate: z.string().nullable().optional(),
    referenceNumber: z.union([z.string(), z.number()]).nullable().optional(),
  }),
} satisfies RequestSchemas;

export const deleteDailyScanInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

export function readAfterId(value: unknown): number | null {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

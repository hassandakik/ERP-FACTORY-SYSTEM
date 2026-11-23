// Extracted from ./analyze.ts
import { z } from "zod";
import { emptyQuery, type RequestSchemas } from "../../lib/validateRequest";

const numberish = z.union([z.number(), z.string()]);

// Sent by client/src/pages/supplierprofitcheck/useSupplierProfitCheckModelPart1.ts.
// The handler keeps its supplierId, sourceType and proformaId checks.
export const analyzeInput = {
  query: emptyQuery,
  body: z.strictObject({
    supplierId: numberish.optional(),
    fromDate: z.string().nullable().optional(),
    toDate: z.string().nullable().optional(),
    sourceType: z.string().optional(),
    proformaId: numberish.nullable().optional(),
    containerIds: z.array(numberish).optional(),
    sellPriceSource: z.string().nullable().optional(),
    locationId: numberish.nullable().optional(),
  }),
} satisfies RequestSchemas;

export const VALID_SOURCE_TYPES = new Set(["all", "proforma", "otw_containers"]);

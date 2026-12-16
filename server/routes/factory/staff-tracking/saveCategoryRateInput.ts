import { z } from "zod";
import { emptyQuery, type RequestSchemas } from "../../../lib/validateRequest";

// The handler keeps its own checks and message; this fixes the shape the
// category rates panel sends.
export const saveCategoryRateInput = {
  query: emptyQuery,
  body: z.strictObject({
    category: z.string().optional(),
    effectiveFrom: z.string().optional(),
    enabled: z.boolean().optional(),
    ratePerExtraBale: z.union([z.number(), z.string()]).optional(),
    note: z.string().nullable().optional(),
    requestKey: z.string().optional(),
  }),
} satisfies RequestSchemas;

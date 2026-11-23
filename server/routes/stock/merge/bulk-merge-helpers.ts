// Extracted from ./bulk-merge.ts
import { z } from "zod";
import { emptyQuery, type RequestSchemas } from "../../../lib/validateRequest";

// BulkMergeStockItemsCard sends { pairs: [{ oldCode, keepCode }] }. A pair
// missing a code is reported as skipped by the handler, so codes stay optional.
export const bulkMergeInput = {
  query: emptyQuery,
  body: z.strictObject({
    pairs: z
      .array(
        z.strictObject({
          oldCode: z.string().nullable().optional(),
          keepCode: z.string().nullable().optional(),
        })
      )
      .nullable()
      .optional(),
  }),
} satisfies RequestSchemas;

import { buildOverview } from "../../../../routes/factory/customer-orders/loading-dispatch-allocation/loadingDispatchAllocationRoutesBuildOverview";
import { z } from "zod";
import { emptyQuery, positiveIntParam, type RequestSchemas } from "../../../../lib/validateRequest";
import { defined } from "@shared/defined";

// No client sends this today. parsePlan keeps its own INVALID_* answers for
// duplicate codes, negative or fractional quantities and bad bale ids.
export const saveAllocationsInput = {
  params: z.strictObject({ id: positiveIntParam, dispatchId: positiveIntParam }),
  query: emptyQuery,
  body: z.strictObject({
    lines: z
      .array(
        z.strictObject({
          articleCode: z.union([z.string(), z.number()]).nullable().optional(),
          expectedQty: z.number().optional(),
        })
      )
      .optional(),
    baleIds: z.array(z.number()).optional(),
    autoAssignBales: z.boolean().optional(),
  }),
} satisfies RequestSchemas;

/** The overview row of an article the plan already validated as loaded. */
export function validatedArticle(overview: ReturnType<typeof buildOverview>, articleCode: string) {
  return defined(
    overview.articles.find((a) => a.articleCode === articleCode),
    "validated loading article"
  );
}

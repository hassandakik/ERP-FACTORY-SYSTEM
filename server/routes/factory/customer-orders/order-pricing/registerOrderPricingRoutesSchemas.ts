/**
 * Request schemas for the order pricing routes in ./registerOrderPricingRoutes.ts
 * and ./registerOrderRepricingRoutes.ts. The handlers keep their own
 * required-field and price checks; these pin the shape.
 */
import { z } from "zod";
import { emptyBody, emptyQuery, idParams, type RequestSchemas } from "../../../../lib/validateRequest";

/** The repair scans the session company's open orders and takes no input. */
export const repairPerKgPricesInput = { query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

/** Both reprice actions take only the order id (orderIdOf keeps its own id check). */
export const repriceOrderInput = { params: idParams, query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

/** POST /api/factory/customer-orders/:id/apply-proforma-prices */
export const applyProformaPricesInput = {
  params: idParams,
  query: emptyQuery,
  body: z.strictObject({
    proformaId: z.union([z.number(), z.string()]).nullable().optional(),
    source: z.literal("saved-agreed").optional(),
  }),
} satisfies RequestSchemas;

/** PATCH /api/factory/customer-orders/:id/bales/reprice-article */
export const repriceArticleInput = {
  params: idParams,
  query: emptyQuery,
  body: z.strictObject({
    articleCode: z.string().optional(),
    pricePerBale: z.union([z.number(), z.string()]).nullable().optional(),
  }),
} satisfies RequestSchemas;

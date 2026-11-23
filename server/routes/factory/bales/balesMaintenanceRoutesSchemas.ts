/**
 * Request schemas for the bale maintenance routes in ./balesMaintenanceRoutes.ts
 * and ./registerBalesMaintenanceRoutesPart1.ts. The handlers keep parseId,
 * their Number()/parseMoneyInput conversions and their own 400 messages; the
 * schemas pin the shape the factory screens send.
 */
import { z } from "zod";
import { emptyBody, emptyQuery, stringIdParams, type RequestSchemas } from "../../../lib/validateRequest";

const numberOrString = z.union([z.number(), z.string()]);

/** PATCH /api/factory/bales/:id/product-name */
export const productNameInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: z.strictObject({ name: z.string().optional() }),
} satisfies RequestSchemas;

/** PATCH /api/factory/bales/:id/assign-worker */
export const assignWorkerInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: z.strictObject({ workerId: numberOrString.nullable().optional() }),
} satisfies RequestSchemas;

/** PATCH /api/factory/bales/bulk-assign-worker */
export const bulkAssignWorkerInput = {
  query: emptyQuery,
  body: z.strictObject({
    baleIds: z.array(numberOrString).optional(),
    workerId: numberOrString.nullable().optional(),
  }),
} satisfies RequestSchemas;

/** PATCH /api/factory/bales/:id/weight */
export const weightInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: z.strictObject({ weightKg: numberOrString.optional() }),
} satisfies RequestSchemas;

/** POST /api/factory/bales/:id/repack */
export const repackInput = { params: stringIdParams, query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

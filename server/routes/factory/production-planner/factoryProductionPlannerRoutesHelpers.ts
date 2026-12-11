// Extracted from ./factoryProductionPlannerRoutes.ts
import { z } from "zod";
import { emptyBody, emptyQuery, stringParam, type RequestSchemas } from "../../../lib/validateRequest";

// The date segment goes to SQL as-is, so any non-empty segment is accepted here.
const planDateParams = z.strictObject({ date: stringParam });

// Values are bound straight into SQL parameters; Postgres casts numeric strings.
const planNumber = z.union([z.number(), z.string()]);

export const savePlanInput = {
  params: planDateParams,
  query: emptyQuery,
  body: z.strictObject({
    notes: z.string().nullable().optional(),
    categoryIds: z.array(planNumber).nullable().optional(),
    entries: z
      .array(
        z.strictObject({
          workerId: planNumber,
          targetBales: planNumber.nullable().optional(),
          workerCount: planNumber.nullable().optional(),
        })
      )
      .nullable()
      .optional(),
  }),
} satisfies RequestSchemas;

export const deletePlanInput = { params: planDateParams, query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

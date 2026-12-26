// Extracted from ./registerStockAllocationV3LoadRoutes.ts
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import type { Request } from "express";
import { z } from "zod";
import { emptyBody, emptyQuery, stringIdParams, type RequestSchemas } from "../../../lib/validateRequest";

// No client page calls these yet; tests/factory-v3-load-write-routes.test.ts sends this shape.
export const createLoadInput = {
  query: emptyQuery,
  body: z.strictObject({
    proformaId: z.union([z.number(), z.string()]).nullable().optional(),
    loadName: z.string().nullable().optional(),
    expectedLoadDate: z.string().nullable().optional(),
    notes: z.string().nullable().optional(),
  }),
} satisfies RequestSchemas;

export const v3LoadActionInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

export function getCompanyId(req: Request): number | null {
  return resolveActiveCompanyId(req);
}

export function getUserInfo(req: Request) {
  return {
    id: req.user?.id ?? null,
    name: req.user?.username ?? null,
  };
}

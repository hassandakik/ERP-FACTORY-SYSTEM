import { z } from "zod";
import { emptyQuery, idParams, type RequestSchemas } from "../lib/validateRequest";

export const supplierItemDeletionInput = {
  params: idParams,
  query: emptyQuery,
  body: z.discriminatedUnion("mode", [
    z.strictObject({ mode: z.literal("preview") }),
    z.strictObject({ mode: z.literal("delete"), confirmationHash: z.string().regex(/^[a-f0-9]{64}$/) }),
  ]),
} satisfies RequestSchemas;

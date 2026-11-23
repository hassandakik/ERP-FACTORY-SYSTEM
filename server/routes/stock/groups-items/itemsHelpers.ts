// Extracted from ./items.ts
import { insertStockItemSchema } from "@shared/schema";
import { z } from "zod";
import { emptyQuery, type RequestSchemas } from "../../../lib/validateRequest";

// The handler reads each cell with String(...).trim() and checks it.
const renameCell = z.union([z.string(), z.number()]).nullable().optional();

export const updateNamesByCodeInput = {
  query: emptyQuery,
  body: z.strictObject({
    rows: z.array(z.strictObject({ code: renameCell, newName: renameCell })).optional(),
  }),
} satisfies RequestSchemas;

export const createStockItemInput = {
  query: emptyQuery,
  body: insertStockItemSchema
    .omit({ companyId: true })
    .extend({
      // sent by client/src/components/StockItemCreateDialog.tsx and accountingcreate/EntityFormWrapper.tsx;
      // not used (the session company is injected)
      companyId: z.unknown().optional(),
    })
    .strict(),
} satisfies RequestSchemas;

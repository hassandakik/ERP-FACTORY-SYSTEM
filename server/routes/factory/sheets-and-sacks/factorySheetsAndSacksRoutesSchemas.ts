// Extracted from ./factorySheetsAndSacksRoutes.ts
import { z } from "zod";
import { emptyBody, emptyQuery, stringIdParams, type RequestSchemas } from "../../../lib/validateRequest";

const optionalText = z.string().nullable().optional();
const optionalNumberLike = z.union([z.number(), z.string()]).nullable().optional();

// client/src/pages/factory/factorysheetsandsacks/components/ItemFormDialog.tsx (POST and PATCH).
const itemBody = z.strictObject({
  type: optionalText,
  name: optionalText,
  size: optionalText,
  quantity: optionalNumberLike,
  unitPrice: optionalNumberLike,
  packQty: optionalNumberLike,
  pcsPerPack: optionalNumberLike,
  rowColor: optionalText,
  notes: optionalText,
});
export const createItemInput = { query: emptyQuery, body: itemBody } satisfies RequestSchemas;
export const updateItemInput = { params: stringIdParams, query: emptyQuery, body: itemBody } satisfies RequestSchemas;

// RestockDialog.tsx / DeductDialog.tsx.
export const stockMoveInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: z.strictObject({ pieces: optionalNumberLike, packs: optionalNumberLike, notes: optionalText }),
} satisfies RequestSchemas;
export const deleteItemInput = { params: stringIdParams, query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

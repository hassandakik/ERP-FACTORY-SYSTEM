// Extracted from ./chatbotPoImportRoutes.ts
import { z } from "zod";
import { emptyQuery, type RequestSchemas } from "../../lib/validateRequest";

// Amounts go through parseMoneyInput / String(); the draft carries strings for
// line amounts and numbers for charges.
const amount = z.union([z.string(), z.number()]).nullable().optional();

const text = z.string().nullable().optional();

export const confirmPoImportInput = {
  query: emptyQuery,
  body: z.strictObject({
    poNumber: text,
    containerNumber: text,
    importDate: text,
    currency: text,
    currencyConfirmed: z.boolean().optional(),
    supplierId: z.union([z.number(), z.string()]).nullable().optional(),
    exchangeRate: amount,
    lines: z
      .array(
        z.strictObject({
          rawName: text,
          rawCode: z.unknown().optional(), // sent by client/src/components/chat-widget/POImportDraftCard.tsx; not used
          stockItemId: z.union([z.number(), z.string()]).nullable().optional(),
          stockItemName: z.unknown().optional(), // sent by client/src/components/chat-widget/POImportDraftCard.tsx; not used
          itemName: text,
          qty: amount,
          rate: amount,
          lineTotal: z.unknown().optional(), // sent by client/src/components/chat-widget/POImportDraftCard.tsx; not used
        })
      )
      .optional(),
    charges: z
      .strictObject({
        freight: amount,
        surcharge: amount,
        fumigation: amount,
        documentCharges: amount,
        discount: amount,
        otherCharges: amount,
      })
      .nullable()
      .optional(),
  }),
} satisfies RequestSchemas;

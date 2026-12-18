// Extracted from ./normalIntercompanyVoucherRoutes.ts
import { z } from "zod";
import { emptyQuery, type RequestSchemas } from "../../lib/validateRequest";

// The strict form of `ordinary`: what the voucher form's live match check sends.
export const voucherPreviewInput = {
  query: emptyQuery,
  body: z.strictObject({
    propertiesReceiptOnly: z.literal(true).optional(),
    voucherType: z.enum(["Payment", "Receipt"]),
    // The posting body's date may come along with a preview; the match ignores it.
    voucherDate: z.string().optional(),
    paymentAccountType: z.string().min(1),
    paymentAccountId: z.number().int().positive(),
    entries: z
      .array(
        z.strictObject({
          accountType: z.string().min(1),
          accountId: z.number().int().positive(),
          amount: z.union([z.string(), z.number()]).optional(),
        })
      )
      .min(1),
  }),
} satisfies RequestSchemas;

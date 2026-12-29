// Extracted from ./intercompany-linked-edits.ts
import { z } from "zod";

export const positive = z.number().int().positive();

export const cents = z
  .string()
  .regex(/^\d+(\.\d{1,2})?$/)
  .max(28);

export const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const requestKey = z
  .string()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9._:-]+$/);

export const reason = z.string().trim().min(3).max(1000);

export const alloc = z
  .object({
    tradeId: positive,
    expectedVersion: positive,
    amount: cents,
  })
  .strict();

export const edit = z
  .object({
    expectedVersion: positive,
    requestKey,
    postingDate: date,
    reason,
    lines: z
      .array(
        z
          .object({
            lineLinkId: positive,
            quantity: z.string().min(1).max(40),
            rate: z.string().min(1).max(40),
            itemName: z.string().trim().min(1).max(300),
            replacementStockItemId: positive.optional(),
          })
          .strict()
      )
      .min(1)
      .max(3000),
  })
  .strict();

export const additionEdit = edit
  .extend({
    postingDate: date.optional(),
    addition: z
      .object({
        stockItemId: positive,
        quantity: z.string().min(1).max(40),
        rate: cents,
        documentCharges: cents,
        documentReference: z.string().trim().min(5).max(180),
        confirmedSupplierCorrection: z.literal(true),
      })
      .strict(),
  })
  .strict();

export const confirm = z
  .object({
    sourceCompanyId: positive,
    invoiceKey: z.string().min(3).max(120),
    chargeType: z.enum(["freight", "surcharge", "fumigation", "documentCharges", "otherCharges"]),
    creditorAccountId: positive.optional(),
    faceAmount: cents,
    evidenceReference: z.string().min(3).max(500),
    postingDate: date,
    reason,
    requestKey,
    allocations: z.array(alloc).min(1).max(100),
  })
  .strict();

export const partialReturnEdit = z
  .object({
    expectedVersion: positive,
    requestKey,
    postingDate: date,
    reason,
    partialReturn: z
      .object({
        receiptId: positive,
        documentCharges: cents,
        documentReference: z.string().trim().min(5).max(180),
        confirmed: z.literal(true),
        rows: z
          .array(
            z
              .object({
                receiptItemId: positive,
                quantity: z.string().min(1).max(40),
                reference: z.string().trim().min(4).max(2000),
              })
              .strict()
          )
          .min(1)
          .max(100),
      })
      .strict(),
  })
  .strict();

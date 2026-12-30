/**
 * Request schema for POST /api/stock-transfers and POST /api/stock-transfer-orders
 * (./create.ts). The handler keeps its own inventory-safety checks and their
 * messages; this schema fixes the accepted shape and rejects unknown fields.
 * Ids and amounts stay as the caller sent them (number or string): the
 * handler and createStockTransferTx compare and convert them themselves.
 */
import { z } from "zod";
import type { RequestSchemas } from "../../lib/validateRequest";

const idValue = z.union([z.number(), z.string()]);
const amount = z.union([z.number(), z.string()]);

const transferLine = z.strictObject({
  stockItemId: idValue.nullable().optional(),
  sourceLocationId: idValue.nullable().optional(),
  quantity: amount.nullable().optional(),
  rate: amount.nullable().optional(),
  stockItemName: z.unknown().optional(), // sent by client/src/pages/pos/postransferorders/components/CreateTransferDialog.tsx; not used
});

const transferCharge = z.strictObject({
  description: z.string().trim().min(1).max(250),
  debitAccountId: z.number().int().positive(),
  creditAccountId: z.number().int().positive(),
  amount: z.string().max(30),
  currency: z.string().max(10),
  fxRateToUsd: z.string().max(30),
});

export const createStockTransferInput = {
  body: z.strictObject({
    charges: z.array(transferCharge).min(1).max(250).optional(),
    chargeLifecycle: z
      .strictObject({
        transferId: z.number().int().positive(),
        action: z.enum(["attach", "save-draft", "finalize", "revise", "reverse", "make-optional", "reopen", "repost"]),
        sourceApproval: z.strictObject({
          source: z.literal(135),
          destination: z.number().int().positive(),
          lines: z.string().min(1).max(10000),
        }).optional(),
        expectedRevision: z.number().int().nonnegative(),
        dateChange: z.strictObject({ from: z.string().date(), to: z.string().date() }).optional(),
        expectedOrder: z
          .strictObject({
            voucherDate: z.string().date(),
            destinationLocationId: z.number().int().positive(),
            optional: z.boolean(),
            lines: z.string().min(1).max(500000),
          })
          .optional(),
        clearDraftCharges: z.literal(true).optional(),
        keepDraft: z.boolean().optional(),
        requestId: z.string().regex(/^[A-Za-z0-9.:-]{1,120}$/),
        charges: z.array(transferCharge).max(250).optional(),
      })
      .optional(),
    voucherId: idValue.nullable().optional(),
    sourceLocationId: idValue.nullable().optional(),
    destinationLocationId: idValue.nullable().optional(),
    notes: z.string().nullable().optional(),
    items: z.array(transferLine).nullable().optional(),
    allowNegativeInventory: z.boolean().nullable().optional(),
    voucherDate: z.string().nullable().optional(),
    optional: z.boolean().nullable().optional(),
    // Offline outbox / request identity: the idempotency key for a replayed create.
    clientRequestId: z.string().nullable().optional(),
    // Refused by the handler with its own message: the route sets the workflow origin.
    workflowOrigin: z.unknown().optional(),
  }),
} satisfies RequestSchemas;

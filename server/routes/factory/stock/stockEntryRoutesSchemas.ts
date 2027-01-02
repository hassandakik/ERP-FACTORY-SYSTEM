// Extracted from ./stockEntryRoutes.ts: request schemas for the factory stock entry, bale import and
// stock removal write routes. These routes are also replayed from the legacy browser offline queue
// (client/src/lib/offlineQueue.ts), so the shapes accept what the current forms send.
import { z } from "zod";
import { emptyQuery, type RequestSchemas } from "../../../lib/validateRequest";

const numberLike = z.union([z.number(), z.string()]);
const optionalNumberLike = numberLike.nullable().optional();
const optionalText = z.string().nullable().optional();

/**
 * One cart line. client/src/pages/factory/bale-stock-entry/useStockEntryTabSubmission.ts sends
 * { productId, qty, weightPerBaleKg, finalizedBy, productionPositionId };
 * client/src/pages/factory/wipersreentry/useWipersReEntryData.ts sends { productId, quantity, weightPerBale, finalizedBy }.
 */
const stockEntryItem = z.strictObject({
  productId: optionalNumberLike,
  qty: optionalNumberLike,
  quantity: optionalNumberLike,
  weightPerBale: optionalNumberLike,
  weightPerBaleKg: optionalNumberLike,
  finalizedBy: optionalNumberLike,
  productionPositionId: optionalNumberLike,
});

export const stockEntryInput = {
  query: emptyQuery,
  body: z.strictObject({
    items: z.array(stockEntryItem).nullable().optional(),
    erpLocationId: optionalNumberLike,
    mixBatchId: optionalNumberLike,
    entryDate: optionalText,
    customerId: z.unknown().optional(), // sent by client/src/pages/factory/bale-stock-entry/useStockEntryTabSubmission.ts; not used
    logoId: z.unknown().optional(), // sent by client/src/pages/factory/bale-stock-entry/useStockEntryTabSubmission.ts; not used
  }),
} satisfies RequestSchemas;

export const pendingStockEntryInput = {
  query: emptyQuery,
  body: stockEntryInput.body.extend({
    pending: z.literal(true).optional(),
    pendingIds: z.array(z.number().int().positive()).min(1).max(500).optional(),
    pendingRequestId: z.string().uuid().optional(),
    items: z
      .array(stockEntryItem.extend({ overrideLogoId: optionalNumberLike, pending: z.boolean().optional() }))
      .nullable()
      .optional(),
  }),
} satisfies RequestSchemas;

/** One parsed Excel row from client/src/pages/factory/bale-stock-entry/ImportBalesTab.tsx (ImportBaleRow). */
const importedBale = z.strictObject({
  itemName: optionalText,
  weight: optionalNumberLike,
  barcode: optionalText,
  quantity: optionalNumberLike,
  productionDate: optionalText,
  refNumber: optionalText,
});

export const baleImportInput = {
  query: emptyQuery,
  body: z.strictObject({
    erpLocationId: optionalNumberLike,
    bales: z.array(importedBale).nullable().optional(),
  }),
} satisfies RequestSchemas;

const supervisorFields = {
  supervisorUsername: optionalText,
  supervisorPassword: optionalText,
  reason: optionalText,
};

// useRemoveFromStockTabState.ts, useBalesHistoryRowActions.ts, useWipersReEntryData.ts.
export const removeBalesInput = {
  query: emptyQuery,
  body: z.strictObject({ baleIds: z.array(z.number()).nullable().optional(), ...supervisorFields }),
} satisfies RequestSchemas;

// client/src/pages/factory/factorylocationinventory/useFactoryLocationInventoryActions.ts.
export const removeBalesByProductInput = {
  query: emptyQuery,
  body: z.strictObject({
    productId: z.number().nullable().optional(),
    locationId: z.number().nullable().optional(),
    qty: z.number().nullable().optional(),
    ...supervisorFields,
  }),
} satisfies RequestSchemas;

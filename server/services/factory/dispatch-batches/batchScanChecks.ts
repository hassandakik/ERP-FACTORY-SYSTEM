import { z } from "zod";
import { emptyQuery, idParams, type RequestSchemas } from "../../../lib/validateRequest";
import { customerDispatchBatches } from "@shared/schema";

// The handlers keep their own "barcode is required" check and message.
export const scanBaleInput = {
  params: idParams,
  query: emptyQuery,
  body: z.strictObject({ barcode: z.string().optional() }),
} satisfies RequestSchemas;

export const removeScanInput = {
  params: idParams,
  query: emptyQuery,
  body: z.union([z.undefined(), z.strictObject({ reason: z.string().nullable().optional() })]),
} satisfies RequestSchemas;

type DispatchBatch = typeof customerDispatchBatches.$inferSelect;
export function assertBatchAcceptsScans(batch: DispatchBatch | undefined): asserts batch is DispatchBatch {
  if (!batch) throw new Error("Dispatch batch not found");
  if (batch.status === "INVOICED") throw new Error("Batch already invoiced");
  if (batch.status === "CANCELLED") throw new Error("Batch is cancelled");
}

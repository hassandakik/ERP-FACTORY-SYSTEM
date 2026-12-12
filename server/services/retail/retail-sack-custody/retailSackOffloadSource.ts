import { z } from "zod";
import { readSubmittedSack } from "./retailSackBatchModel";

const id = z.number().int().positive().max(2147483647);
const quantity = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const stateSchema = z.strictObject({
  destinationLocationId: id,
  sourceAccountId: id,
  destinationAccountId: id,
  quantity,
  exactValue: z.string().regex(/^\d{1,14}\.\d{6}$/),
  bookedValue: z.string().regex(/^\d{1,14}\.\d{2}$/),
});
const offloadEvidence = z.object({
  submittedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  receivingAccountId: id,
  pendingAccountId: id.nullable(),
  offloadState: stateSchema.optional(),
});
export function readOffloadSource(sackId: number, raw: unknown) {
  const sack = readSubmittedSack(sackId, raw);
  return { ...sack, ...offloadEvidence.parse(raw) };
}

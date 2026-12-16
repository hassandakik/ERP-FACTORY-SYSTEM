import { z } from "zod";
const id = z.number().int().positive().max(2147483647);
const quantity = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const version = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const line = z.strictObject({ variantId: id, quantity });
const key = z.string().trim().min(12).max(100);
const identity = { sackId: id, expectedVersion: version };
const selection = z.discriminatedUnion("mode", [
  z.strictObject({ ...identity, mode: z.literal("all") }),
  z.strictObject({ ...identity, mode: z.literal("partial"), lines: z.array(line).min(1).max(50000) }),
]);
export const sackBulkOffloadSchema = z.strictObject({
  companyId: id,
  idempotencyKey: key,
  toLocationId: id,
  sacks: z.array(selection).min(1).max(50),
});
export const sackOffloadSchema = z.strictObject({
  idempotencyKey: key,
  expectedVersion: version,
  toLocationId: id,
  lines: z.array(line).min(1).max(50000),
});
export type Selection = z.infer<typeof selection>;
export const sackOffloadResultSchema = z
  .object({
    operationId: id,
    sackId: id,
    sackReference: z.string(),
    fromLocationId: id,
    toLocationId: id,
    version,
    movedQuantity: quantity,
    movedValue: z.string(),
    bookedValue: z.string(),
    remainingQuantity: z.number().int().nonnegative(),
    remainingValue: z.string(),
    cumulativeQuantity: quantity,
    cumulativeValue: z.string(),
    cumulativeBookedValue: z.string(),
    voucherId: id.nullable(),
  })
  .passthrough();
export const bulkResultSchema = z
  .object({
    operationId: id,
    toLocationId: id,
    movedQuantity: quantity,
    movedValue: z.string(),
    sacks: z.array(sackOffloadResultSchema),
    fingerprint: z.string(),
  })
  .passthrough();

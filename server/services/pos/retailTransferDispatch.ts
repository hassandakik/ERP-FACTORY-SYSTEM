import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { retailStockOperations } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { emptyQuery, type RequestSchemas } from "../../lib/validateRequest";

export const IN_TRANSIT_ASSET = "RETAIL-IN-TRANSIT";

export const idempotency = z.string().trim().min(8).max(191);

const dispatchSchema = z.strictObject({
  idempotencyKey: idempotency,
  variantId: z.coerce.number().int().positive(),
  fromLocationId: z.coerce.number().int().positive(),
  toLocationId: z.coerce.number().int().positive(),
  quantity: z.coerce.number().int().positive().max(100000),
  notes: z.string().trim().max(1000).optional(),
});
export const dispatchInput = { query: emptyQuery, body: dispatchSchema } satisfies RequestSchemas;

export type TransferMeta = {
  status?: "otw" | "received" | "deleted";
  variantId?: number;
  productName?: string;
  barcode?: string;
  imageUrls?: string[];
  color?: string;
  size?: string;
  fromLocationId?: number;
  toLocationId?: number;
  quantity?: number;
  sourceUnitCost?: string;
  inTransitValue?: string;
  sackStock?: unknown;
  dispatchedAt?: string;
  voucherDate?: string;
  revision?: number;
  receivedAt?: string;
  receivedBy?: string;
  receiveIdempotencyKey?: string;
  notes?: string | null;
};

export const metadata = (value: Record<string, unknown>): TransferMeta => value as TransferMeta;

export async function replayTransferDispatch(
  tx: DbTransaction,
  companyId: number,
  body: z.infer<typeof dispatchInput.body>
) {
  const [existing] = await tx
    .select({
      id: retailStockOperations.id,
      operationType: retailStockOperations.operationType,
      metadata: retailStockOperations.metadata,
    })
    .from(retailStockOperations)
    .where(
      and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.idempotencyKey, body.idempotencyKey))
    )
    .limit(1);
  if (existing?.operationType !== "transfer_dispatch")
    throw new Error("This operation key belongs to another stock transaction");
  const prior = metadata(existing.metadata ?? {});
  if (prior.status === "deleted") throw new Error("This transfer was deleted; create a new transfer instead");
  // An idempotent replay may not change the stock move while silently
  // reporting success for the old request.
  assertSameDispatch(prior, body);
  return { replayed: true, operationId: existing.id, status: prior.status };
}

function assertSameDispatch(prior: TransferMeta, body: z.infer<typeof dispatchInput.body>) {
  if (
    prior.variantId !== body.variantId ||
    prior.fromLocationId !== body.fromLocationId ||
    prior.toLocationId !== body.toLocationId ||
    prior.quantity !== body.quantity ||
    (prior.notes ?? "") !== (body.notes ?? "")
  ) {
    throw new Error("Transfer idempotency key belongs to a different dispatch");
  }
}

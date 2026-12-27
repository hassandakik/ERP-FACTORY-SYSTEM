import type { z } from "zod";
import { and, eq } from "drizzle-orm";
import { retailPosSales, retailStockOperations } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { retailExchangeInput } from "../../routes/pos/retailStockOpsRoutesSchemas";
import { toMoney } from "../../lib/money";

export async function replayRetailExchange(
  tx: DbTransaction,
  companyId: number,
  body: z.infer<typeof retailExchangeInput.body>,
  allowedLocations: number[] | null
) {
  const [previous] = await tx
    .select({ metadata: retailStockOperations.metadata })
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        eq(retailStockOperations.operationType, "exchange"),
        eq(retailStockOperations.referenceId, String(body.saleId)),
        eq(retailStockOperations.idempotencyKey, body.idempotencyKey)
      )
    )
    .limit(1);
  if (!previous) throw Error("Exchange request ID already used for a different operation");
  const meta = previous.metadata;
  // Older exchanges can contain only the refund split. Where available,
  // the replacement or original sale proves the register used for this exchange.
  const replacementId = Number(meta.newSaleId ?? 0);
  const [sale] = await tx
    .select({ locationId: retailPosSales.locationId })
    .from(retailPosSales)
    .where(and(eq(retailPosSales.companyId, companyId), eq(retailPosSales.id, replacementId || body.saleId)))
    .limit(1);
  if (sale ? sale.locationId !== body.locationId : Boolean(replacementId || allowedLocations)) {
    throw Error("Exchange location must match the original exchange location");
  }
  return existingExchangeSummary(meta);
}

function existingExchangeSummary(meta: Record<string, unknown>) {
  return {
    replayed: true,
    operationId: 0,
    returnId: Number(meta.returnId ?? 0),
    newSaleId: Number(meta.newSaleId ?? 0),
    refundValue: toMoney(meta.refundValue as string | number | null | undefined),
    receivableReversed: meta.receivableReversed == null ? null : toMoney(meta.receivableReversed as string | number),
    tenderRefund: meta.tenderRefund == null ? null : toMoney(meta.tenderRefund as string | number),
  };
}

import { stockItems } from "@shared/schema";
import { and, eq, inArray, isNull } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import { matchLinkedProductPair } from "./linkedProductPair";
import { rejectEdit, type EditIdentity, type TradeData } from "../tradeSyncLoadTradeTx";

/** Only use registered, existing products. Never create articles or guess from a similar description. */
export async function resolveLinkedProductPair(
  tx: DbTransaction,
  data: TradeData,
  actor: EditIdentity,
  oldSourceId: number | null,
  oldDestinationId: number | null,
  selectedId: number
) {
  if (data.originKind !== "excel" || !oldSourceId || !oldDestinationId)
    rejectEdit(
      "Only open imported linked POs with verified existing products can replace an article.",
      "IC_PRODUCT_UNSUPPORTED"
    );
  const source = data.trade.sourceCompanyId;
  const destination = data.trade.destinationCompanyId;
  const companies = [source, destination];
  const original = await tx
    .select()
    .from(stockItems)
    .where(
      and(inArray(stockItems.companyId, companies), inArray(stockItems.id, [oldSourceId, oldDestinationId, selectedId]))
    )
    .orderBy(stockItems.id)
    .for("share");
  const oldSource = original.find((item) => item.id === oldSourceId && item.companyId === source);
  const oldDestination = original.find((item) => item.id === oldDestinationId && item.companyId === destination);
  const selected = original.find((item) => item.id === selectedId && item.companyId === actor.initiatingCompanyId);
  if (!oldSource || !oldDestination || !selected || !selected.active || selected.deletedAt)
    rejectEdit("Select an active product from the company you are editing in.", "IC_PRODUCT_NOT_FOUND");
  const candidates = await tx
    .select()
    .from(stockItems)
    .where(
      and(
        inArray(stockItems.companyId, companies),
        eq(stockItems.code, selected.code),
        eq(stockItems.active, true),
        isNull(stockItems.deletedAt)
      )
    )
    .orderBy(stockItems.id)
    .limit(3)
    .for("share");
  const pair = matchLinkedProductPair(
    { source, destination },
    [oldSource, oldDestination],
    actor.initiatingCompanyId,
    selectedId,
    candidates
  );
  if (!pair)
    rejectEdit(
      "The replacement must have one active matching code and name in each company and keep the original unit.",
      "IC_PRODUCT_PAIR_REQUIRED"
    );
  return pair;
}

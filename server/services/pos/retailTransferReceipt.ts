import { receiveSackDispatchTx } from "../retail/receiveSackDispatchTx";
import { writeOrdinarySackStockTx } from "../retail/ordinarySackStockTx";
import { z } from "zod";
import type { DbTransaction } from "../../db";
import { emptyQuery, idParams, type RequestSchemas } from "../../lib/validateRequest";
import type { RetailStockValueTracker } from "../retail/retailInventoryJournal";
import { nextAverageCost, setInventoryQuantity } from "../retail/retailStockLedger";
import { idempotency, metadata } from "./retailTransferDispatch";

export const receiveInput = {
  params: idParams,
  query: emptyQuery,
  body: z.strictObject({ idempotencyKey: idempotency }),
} satisfies RequestSchemas;
const toNumber = (value: unknown) => Number(value ?? 0);

type TransferEvidence = ReturnType<typeof metadata> & {
  variantId: number;
  fromLocationId: number;
  toLocationId: number;
  quantity: number;
  sourceUnitCost: string;
  inTransitValue: string;
};
export function assertDispatchEvidence(details: ReturnType<typeof metadata>): asserts details is TransferEvidence {
  if (
    details.status !== "otw" ||
    !details.variantId ||
    !details.toLocationId ||
    !details.fromLocationId ||
    !details.quantity ||
    details.sourceUnitCost == null ||
    details.inTransitValue == null
  )
    throw new Error("Transfer has incomplete dispatch evidence");
}
export async function receiveTransferInventory(
  tx: DbTransaction,
  details: TransferEvidence,
  context: {
    companyId: number;
    transferId: number;
    actorInfo: { userId: string; username?: string | null };
    tracker: RetailStockValueTracker;
    after: number;
    dest: { quantity: number; averageCost: number };
  }
) {
  const { companyId, transferId, actorInfo, tracker, after, dest } = context;
  const received = details.sackStock
    ? await receiveSackDispatchTx(tx, {
        companyId,
        documentId: transferId,
        variantId: details.variantId,
        from: details.fromLocationId,
        to: details.toLocationId,
        quantity: details.quantity,
        allocation: details.sackStock,
        actor: actorInfo,
        tracker,
      })
    : null;
  const legacy = received
    ? null
    : await writeOrdinarySackStockTx(tx, {
        companyId,
        kind: "adjust",
        target: after,
        gainCost: details.sourceUnitCost,
        actor: actorInfo,
        tracker,
        variantId: details.variantId,
        locationId: details.toLocationId,
        eventKey: "receive:" + transferId,
      });
  if (!received && !legacy)
    await setInventoryQuantity(
      tx,
      companyId,
      details.variantId,
      details.toLocationId,
      after,
      nextAverageCost(dest.quantity, dest.averageCost, details.quantity, toNumber(details.sourceUnitCost))
    );
  return received;
}

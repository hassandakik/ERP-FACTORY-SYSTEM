// Extracted from ./ordinarySackStockTx.ts
import { and, eq } from "drizzle-orm";
import { retailStockOperations } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { MoneyDecimal } from "../../lib/money";
import { loadSackPosSourcesTx } from "./retailSackPosStockTx";
import { planSackStockRemoval } from "./retail-sack-custody/retailSackPosAllocation.mjs";
import { applyPhysicalRangeChange } from "./shared/retailSackStockChanges.mjs";
import { readSubmittedSack } from "./retail-sack-custody/retailSackBatchModel";
import { postRetailJournalTx, type RetailJournalActor } from "./retail-sack-custody/retailLedgerPosting";
import { type RetailStockValueTracker } from "./retailInventoryJournal";

export type Basis = {
  companyId: number;
  variantId: number;
  locationId: number;
  actor: RetailJournalActor;
  eventKey: string;
  tracker?: RetailStockValueTracker;
};
export type Request = Basis &
  (
    | {
        kind: "transfer";
        quantity: number;
        destination: number;
        documentId: number;
        revision: number;
        reverse: boolean;
        deferred?: boolean;
      }
    | { kind: "adjust"; target: number; gainCost?: string }
  );
export type Sources = Awaited<ReturnType<typeof loadSackPosSourcesTx>>;
export type Plan = ReturnType<typeof planSackStockRemoval>;
export type Accounts = { from: number; target: number };
type TrackedEvent = Accounts & {
  s: Sources[number];
  chosen: Plan["ranges"];
  booked: InstanceType<typeof MoneyDecimal>;
};

async function movementVoucherTx(tx: DbTransaction, p: Request, event: TrackedEvent, id: number, destination: number) {
  const { s, booked, from, target } = event;
  const { companyId, locationId } = p;
  return postRetailJournalTx(tx, {
    companyId,
    locationId: destination,
    voucherNumber: "RETAIL-SACK-" + (p.kind === "transfer" ? "CUSTODY" : "LOSS") + "-" + id,
    sourceType: p.kind === "transfer" ? "retail-sack-custody" : "retail-sack-stock-loss",
    sourceId: String(id),
    actor: p.actor,
    reason: p.kind === "transfer" ? "Transfer traced stock" : "Record physical shortage",
    description: "Sack " + s.sack.sackReference + " stock movement",
    lines: [
      {
        ledgerAccountId: from,
        amount: booked.negated(),
        narration: "Original booked sack pieces leaving location " + locationId,
      },
      {
        ledgerAccountId: target,
        amount: booked,
        narration:
          p.kind === "transfer"
            ? "Original booked sack pieces entering location " + destination
            : "Physical shortage of original sack pieces",
      },
    ],
  });
}

export async function recordTrackedMovementTx(tx: DbTransaction, p: Request, event: TrackedEvent) {
  const { s, booked, from, target, chosen } = event;
  const { companyId, locationId } = p;
  const type = p.kind === "transfer" ? "sack_custody" : "sack_stock_loss";
  const [op] = await tx
    .insert(retailStockOperations)
    .values({
      companyId,
      operationType: type,
      idempotencyKey: type + ":" + p.eventKey + ":" + s.id,
      referenceId: String(p.kind === "transfer" ? p.documentId : s.id),
      createdBy: p.actor.userId,
      metadata: {},
    })
    .returning({ id: retailStockOperations.id });
  const destination = p.kind === "transfer" ? p.destination : locationId;
  const voucherId = await movementVoucherTx(tx, p, event, op.id, destination);
  const metadata = {
    stage: p.kind === "transfer" && p.deferred ? "dispatch" : "transfer",
    sackId: s.id,
    fromLocationId: locationId,
    toLocationId: destination,
    sourceAccountId: from,
    destinationAccountId: target,
    bookedCost: booked.toFixed(2),
    ranges: chosen,
    voucherId,
    ...(p.kind === "transfer" ? { documentId: p.documentId, revision: p.revision } : { sourceKey: p.eventKey }),
  };
  await tx
    .update(retailStockOperations)
    .set({ metadata })
    .where(and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, op.id)));
  const batches = applyPhysicalRangeChange(
    s.sack.batches,
    chosen,
    p.kind === "transfer"
      ? {
          kind: p.deferred ? "dispatch" : "transfer",
          locationId: destination,
          accountId: target,
          operationId: op.id,
        }
      : { kind: "discard" }
  );
  const updated = { ...s.metadata, batches, version: s.sack.version + 1 };
  readSubmittedSack(s.id, updated);
  await tx
    .update(retailStockOperations)
    .set({ metadata: updated })
    .where(and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, s.id)));
  return op.id;
}

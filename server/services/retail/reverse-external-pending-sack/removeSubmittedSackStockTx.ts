import { MoneyDecimal } from "../../../lib/money";
import type { DbTransaction } from "../../../db";
import { readOffloadSource } from "../retail-sack-custody/retailSackOffloadSource";
import { assertSubmittedSackAssetTx } from "../retail-sack-custody/assertSubmittedSackAssetTx";
import { assertPriorSackOffloadsTx } from "../retail-sack-custody/assertPriorSackOffloadsTx";
import { bookedSackPieceCost, type SaleRange } from "../retail-sack-custody/retailSackPosAllocation.mjs";
import { projectSackOffload, reconcileSackOffload } from "../retail-sack-custody/retailSackOffloadProjection.mjs";
import { exactSackRangeValue } from "../retail-sack-custody/retailSackBatchModel";
import { addMovement, lockInventoryRowExact, setSackInventoryQuantity } from "../retailStockLedger";
import { postRetailJournalTx, type RetailJournalActor, type RetailJournalLine } from "../retail-sack-custody/retailLedgerPosting";
import { verifySackCustodyTx } from "../retail-sack-custody/retailSackCustody";

type Submitted = ReturnType<typeof readOffloadSource>;
type Events = Awaited<ReturnType<typeof assertPriorSackOffloadsTx>>;
type ReversalTerms = { today: string; actor: RetailJournalActor; reason: string };
type ReversalScope = { tx: DbTransaction; companyId: number; sackId: number; sack: Submitted } & ReversalTerms;
function verifyStockReturn(sack: Submitted, events: Events, today: string) {
  if (today < sack.submittedDate || events.some((e) => e.offloadDate > today))
    throw Error("Reversal cannot precede submission or offload");
  const sold = sack.batches.find((r) => r.status === "sold");
  if (sack.batches.some((r) => r.status === "in_transit"))
    throw Error("Receive the dispatched stock before reversing this receipt");
  if (sold)
    throw Error("Return and restock the original POS sale item #" + sold.saleItemId + " before reversing this receipt");
  if (sack.batches.some((r) => r.status === "discarded"))
    throw Error("Written-off pieces cannot be returned to the supplier as physical stock");
}

function groupReturnedStock(sack: Submitted) {
  const totals = new Map<
    string,
    {
      variantId: number;
      locationId: number;
      quantity: number;
      value: InstanceType<typeof MoneyDecimal>;
      ranges: typeof sack.batches;
    }
  >();
  const movedByAccount = new Map<number, SaleRange[]>();
  for (const r of sack.batches) {
    const key = r.variantId + ":" + r.locationId;
    const part = totals.get(key) ?? {
      variantId: r.variantId,
      locationId: r.locationId,
      quantity: 0,
      value: new MoneyDecimal(0),
      ranges: [],
    };
    const value = exactSackRangeValue(sack, r);
    part.quantity += r.quantity;
    part.value = part.value.plus(value);
    part.ranges.push(r);
    totals.set(key, part);
    if (r.status !== "receiving") {
      const account = r.inventoryAccountId ?? sack.offloadState?.destinationAccountId;
      if (!account) throw Error("Missing location asset evidence for offloaded pieces");
      const rows = movedByAccount.get(account) ?? [];
      rows.push({
        ...r,
        sackReference: sack.sackReference,
        value: value.toFixed(6),
      });
      movedByAccount.set(account, rows);
    }
  }
  return { totals, movedByAccount };
}

async function removeReturnedStock(
  { tx, companyId, sackId, sack, actor, reason }: ReversalScope,
  totals: ReturnType<typeof groupReturnedStock>["totals"]
) {
  const projections: ReturnType<typeof projectSackOffload>[] = [];
  for (const p of [...totals.values()].sort((a, b) => a.variantId - b.variantId || a.locationId - b.locationId)) {
    const stock = await lockInventoryRowExact(tx, companyId, p.variantId, p.locationId);
    const projection = projectSackOffload(stock, { quantity: "0", averageCost: "0" }, p.quantity, p.value.toFixed(6));
    projections.push(projection);
    await setSackInventoryQuantity(
      tx,
      { companyId, variantId: p.variantId, locationId: p.locationId },
      projection.source.quantity,
      projection.source.averageCost,
      p.value.negated().toFixed(6)
    );
    await addMovement(tx, {
      companyId,
      variantId: p.variantId,
      locationId: p.locationId,
      movementType: "adjustment",
      before: stock.quantity,
      after: projection.source.quantity,
      quantityDelta: -p.quantity,
      eventKey: `pending-sack:${sackId}:submission-reversal:${p.variantId}:${p.locationId}`,
      referenceType: "pending_sack",
      referenceId: sackId,
      createdBy: actor.userId,
      metadata: {
        sackId,
        sackReference: sack.sackReference,
        kind: "submission_reversal",
        ranges: p.ranges,
        baseValue: p.value.toFixed(6),
        reason,
      },
    });
  }
  const stockReconciliation = reconcileSackOffload(projections, sack.baseTotal);
  return stockReconciliation;
}

function returnJournalLines(sack: Submitted, events: Events, movedByAccount: Map<number, SaleRange[]>) {
  const journal: RetailJournalLine[] = [];
  const lines = new Map(sack.allocation.lines.map((l) => [l.rowNumber, l]));
  let offloaded = new MoneyDecimal(0);
  for (const [account, rows] of movedByAccount) {
    const booked = new MoneyDecimal(
      bookedSackPieceCost(events, rows, (r) => {
        const line = lines.get(r.rowNumber);
        if (!line) throw Error("Original allocation is missing");
        return line;
      })
    );
    offloaded = offloaded.plus(booked);
    journal.push({
      ledgerAccountId: account,
      amount: booked.negated(),
      narration: "Return of offloaded sack " + sack.sackReference,
    });
  }
  if (!offloaded.eq(sack.offloadState?.bookedValue ?? 0))
    throw Error("Offload reversal does not restore the entire booked asset");
  journal.push({
    ledgerAccountId: sack.receivingAccountId,
    amount: offloaded,
    narration: "Restore original receiving asset before receipt reversal",
  });
  return journal;
}

export async function removeSubmittedSackStockTx(
  tx: DbTransaction,
  companyId: number,
  sackId: number,
  raw: unknown,
  { today, actor, reason }: ReversalTerms
) {
  const sack = readOffloadSource(sackId, raw);
  await assertSubmittedSackAssetTx(tx, companyId, sackId, raw, sack.receivingAccountId);
  const events = await assertPriorSackOffloadsTx(tx, companyId, sackId, sack);
  await verifySackCustodyTx(tx, companyId, sack);

  verifyStockReturn(sack, events, today);
  const { totals, movedByAccount } = groupReturnedStock(sack);
  const stockReconciliation = await removeReturnedStock({ tx, companyId, sackId, sack, today, actor, reason }, totals);
  const journal = returnJournalLines(sack, events, movedByAccount);
  const offloadReversalVoucherId = await postRetailJournalTx(tx, {
    companyId,
    voucherDate: today,
    voucherNumber: "RETAIL-SACK-OFFREV-" + sackId,
    sourceType: "retail-sack-offload-reversal",
    sourceId: String(sackId),
    description: "Reverse stock distribution of " + sack.sackReference,
    lines: journal,
    actor,
    reason,
  });
  return {
    stockReconciliation,
    reversedStockQuantity: sack.quantity,
    offloadReversalVoucherId,
    originalOffloadOperationIds: events.map((e) => e.operationId),
  };
}

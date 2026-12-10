import { and, eq, inArray, isNull } from "drizzle-orm";
import {
  retailStockOperations,
  vouchers,
  voucherEntries,
  accountingPostingRequests,
  ledgerAccounts,
  locations,
} from "@shared/schema";
import { z } from "zod";
import type { DbTransaction } from "../../../db";
import { MoneyDecimal } from "../../../lib/money";
import { liveReversalOfTx } from "../../accounting/voucherCorrectionHelpers";
import type { readOffloadSource } from "./retailSackOffloadSource";
import { bookedSackPieceCost } from "./retailSackPosAllocation.mjs";
import { retailSackRangeCost } from "./retailSackCostAllocation.mjs";
import { assertPriorSackOffloadsTx } from "./assertPriorSackOffloadsTx";
import { savedSackSaleAllocationSchema } from "./retailSackPosEvidence";

const id = z.number().int().positive();
const evidence = z.object({
  stage: z.enum(["transfer", "dispatch", "receive"]).default("transfer"),
  sackId: id,
  fromLocationId: id,
  toLocationId: id,
  sourceAccountId: id,
  destinationAccountId: id,
  bookedCost: z.string().regex(/^\d+\.\d{2}$/),
  ranges: savedSackSaleAllocationSchema.shape.ranges,
  documentId: id,
  revision: z.number().int().nonnegative(),
  voucherId: id.nullable(),
});

export async function activeSackInventoryAccountTx(
  tx: DbTransaction,
  companyId: number,
  locationId: number,
  configuredId: number
) {
  const [location] = await tx
    .select({ id: locations.id })
    .from(locations)
    .where(
      and(
        eq(locations.companyId, companyId),
        eq(locations.id, locationId),
        eq(locations.active, true),
        isNull(locations.deletedAt)
      )
    )
    .for("share");
  const [asset] = await tx
    .select({ code: ledgerAccounts.code })
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.companyId, companyId),
        eq(ledgerAccounts.id, configuredId),
        eq(ledgerAccounts.active, true),
        eq(ledgerAccounts.accountType, "Asset"),
        isNull(ledgerAccounts.deletedAt)
      )
    )
    .for("share");
  if (!location || !asset || ["RETAIL-PENDING-SACK", "RETAIL-IN-TRANSIT"].includes(asset.code))
    throw Error("An active location and its stock inventory asset account are required");
  return configuredId;
}

import {
  type SackVoucher,
  matchesSackJournalHeader,
  matchesSackPosting,
  matchesSackTransferSides,
} from "./sackJournalEvidence";

type CustodySack = ReturnType<typeof readOffloadSource>;
type Custody = z.infer<typeof evidence>;
type Scope = { tx: DbTransaction; companyId: number; sack: CustodySack; sackId: number };
type Operation = typeof retailStockOperations.$inferSelect;
type Offloads = Awaited<ReturnType<typeof assertPriorSackOffloadsTx>>;
type LineReader = ReturnType<typeof custodyLineReader>;
type Range = Custody["ranges"][number];
function requireCustodyIds(sack: CustodySack) {
  const ids = [...new Set(sack.batches.flatMap((r) => (r.transferOperationId ? [r.transferOperationId] : [])))];
  for (const r of sack.batches) {
    if (r.transferOperationId) continue;
    if (
      r.status === "receiving"
        ? r.locationId !== sack.locationId
        : r.locationId !== sack.offloadState?.destinationLocationId
    )
      throw Error("Missing transfer evidence for sack location");
  }
  return ids;
}

function custodyLineReader(sack: CustodySack) {
  const originalLines = new Map(sack.allocation.lines.map((line) => [line.rowNumber, line]));
  const sourceLine = (r: { rowNumber: number }) => {
    const line = originalLines.get(r.rowNumber);
    if (!line) throw Error("Original custody allocation is missing");
    return line;
  };
  return sourceLine;
}

async function readCustodyOperations({ tx, companyId }: Scope, group: number[]) {
  const ops = await tx
    .select()
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        eq(retailStockOperations.operationType, "sack_custody"),
        inArray(retailStockOperations.id, group)
      )
    )
    .orderBy(retailStockOperations.id)
    .for("share");
  if (ops.length !== group.length) throw Error("Sack custody operation is missing");
  return ops;
}

function assertCustodyIdentity(
  { sack, sackId }: Scope,
  op: Operation,
  m: Custody,
  amount: InstanceType<typeof MoneyDecimal>
) {
  if (
    m.sackId !== sackId ||
    !m.ranges.length ||
    op.referenceId !== String(m.documentId) ||
    m.fromLocationId === m.toLocationId ||
    m.ranges.some((r) => !isSourceRange(r, m, sack)) ||
    (m.sourceAccountId === m.destinationAccountId || amount.isZero()) !== (m.voucherId === null)
  )
    throw Error("Invalid custody posting identity");
}

function isSourceRange(r: Range, m: Custody, sack: CustodySack) {
  return r.sackId === m.sackId && r.locationId === m.fromLocationId && r.sackReference === sack.sackReference;
}

function verifyCustodyCost(
  m: Custody,
  amount: InstanceType<typeof MoneyDecimal>,
  offloads: Offloads,
  sourceLine: LineReader
) {
  const ends = new Map<number, number>();
  for (const r of [...m.ranges].sort((a, b) => a.rowNumber - b.rowNumber || a.offset - b.offset)) {
    if (r.offset < (ends.get(r.rowNumber) ?? 0) || r.value !== retailSackRangeCost(sourceLine(r), r.offset, r.quantity))
      throw Error("Original transfer range cost or coverage changed");
    ends.set(r.rowNumber, r.offset + r.quantity);
  }
  if (!amount.eq(bookedSackPieceCost(offloads, m.ranges, sourceLine)))
    throw Error("Transferred booked cost does not match original pieces");
}

function coversCustodyRange(x: Range, r: CustodySack["batches"][number]) {
  return (
    x.sackId === r.sackId &&
    x.variantId === r.variantId &&
    x.rowNumber === r.rowNumber &&
    x.offset <= r.offset &&
    x.offset + x.quantity >= r.offset + r.quantity
  );
}

function verifyCurrentCustody(sack: CustodySack, op: Operation, m: Custody) {
  for (const r of sack.batches.filter((r) => r.transferOperationId === op.id)) {
    if (
      r.inventoryAccountId !== m.destinationAccountId ||
      r.locationId !== (m.stage === "dispatch" ? m.fromLocationId : m.toLocationId) ||
      (r.status === "in_transit") !== (m.stage === "dispatch") ||
      !m.ranges.some((x) => coversCustodyRange(x, r))
    )
      throw Error("Current piece is missing from its original custody transfer");
  }
}

async function readCustodyJournal({ tx, companyId }: Scope, op: Operation, voucherId: number) {
  const [v] = await tx
    .select()
    .from(vouchers)
    .where(and(eq(vouchers.companyId, companyId), eq(vouchers.id, voucherId)))
    .for("share");
  const [marker] = await tx
    .select()
    .from(accountingPostingRequests)
    .where(
      and(
        eq(accountingPostingRequests.companyId, companyId),
        eq(accountingPostingRequests.idempotencyKey, "retail-sack-custody:" + op.id)
      )
    );
  const entries = await tx
    .select()
    .from(voucherEntries)
    .where(and(eq(voucherEntries.companyId, companyId), eq(voucherEntries.voucherId, voucherId)))
    .for("share");
  return { v, marker, entries };
}

async function verifyCustodyJournal(
  scope: Scope,
  op: Operation,
  m: Custody,
  amount: InstanceType<typeof MoneyDecimal>
) {
  if (m.voucherId === null) return;
  const { v, marker, entries } = await readCustodyJournal(scope, op, m.voucherId);
  if (
    !v ||
    !matchesCustodyHeader(v, m, op, amount) ||
    !matchesSackPosting(marker, "retail-sack-custody", op.id, m.voucherId) ||
    !matchesSackTransferSides(entries, m.destinationAccountId, m.sourceAccountId, amount) ||
    (await liveReversalOfTx(scope.tx, scope.companyId, m.voucherId))
  )
    throw Error("Sack transfer journal is missing, changed or reversed");
}

function matchesCustodyHeader(v: SackVoucher, m: Custody, op: Operation, amount: InstanceType<typeof MoneyDecimal>) {
  return (
    matchesSackJournalHeader(v, "RETAIL-SACK-CUSTODY-" + op.id, m.toLocationId) &&
    v.currency === "USD" &&
    new MoneyDecimal(v.totalAmount ?? "0").eq(amount)
  );
}

/** Confirm current custody against the source operation and its live journal.
 * An unrelated transfer with the same value must never establish provenance. */
export async function verifySackCustodyTx(
  tx: DbTransaction,
  companyId: number,
  sack: ReturnType<typeof readOffloadSource>
) {
  const ids = requireCustodyIds(sack);
  if (!ids.length) return;
  const sackId = sack.batches[0].sackId;
  const offloads = await assertPriorSackOffloadsTx(tx, companyId, sackId, sack);

  const scope = { tx, companyId, sackId, sack },
    sourceLine = custodyLineReader(sack);
  for (let i = 0; i < ids.length; i += 250) {
    const ops = await readCustodyOperations(scope, ids.slice(i, i + 250));
    for (const op of ops) {
      const m = evidence.parse(op.metadata),
        amount = new MoneyDecimal(m.bookedCost);

      assertCustodyIdentity(scope, op, m, amount);
      verifyCustodyCost(m, amount, offloads, sourceLine);
      verifyCurrentCustody(sack, op, m);
      await verifyCustodyJournal(scope, op, m, amount);
    }
  }
}

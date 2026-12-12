import { and, eq, sql } from "drizzle-orm";
import { accountingPostingRequests, wasteDispatches } from "@shared/schema";

import type { DbTransaction } from "../../db";
import { infrastructurePostingIdentity } from "../accounting/infrastructureVoucherIdentity";

const MAX_COLLISION_SKIPS = 1000;

export function wasteDispatchPostingIdentity(companyId: number, dispatchNumber: string) {
  return infrastructurePostingIdentity("waste-dispatch", `${companyId}:${dispatchNumber}`, "consumption");
}

async function numberTaken(tx: DbTransaction, companyId: number, candidate: string): Promise<boolean> {
  const [dispatch] = await tx
    .select({ id: wasteDispatches.id })
    .from(wasteDispatches)
    .where(and(eq(wasteDispatches.companyId, companyId), eq(wasteDispatches.dispatchNumber, candidate)))
    .limit(1);
  if (dispatch) return true;
  const [posting] = await tx
    .select({ id: accountingPostingRequests.id })
    .from(accountingPostingRequests)
    .where(
      and(
        eq(accountingPostingRequests.companyId, companyId),
        eq(accountingPostingRequests.idempotencyKey, wasteDispatchPostingIdentity(companyId, candidate).idempotencyKey)
      )
    )
    .limit(1);
  return !!posting;
}

/**
 * Allocates the next WD-{year}-{seq} number inside the caller's transaction.
 *
 * The number used to be `count(*) + 1` read before the transaction: two
 * concurrent dispatches got the same number (and collided on the posting
 * identity derived from it), and deleting an earlier dispatch made the next one
 * take a number a later dispatch still held. A per-company transaction lock now serialises allocation until the
 * caller commits; the sequence continues from the highest number (or count)
 * already issued and skips any number a dispatch or its posting still holds.
 */
export async function allocateWasteDispatchNumberTx(
  tx: DbTransaction,
  companyId: number,
  year: number
): Promise<string> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`waste-dispatch-number:${companyId}`}))`);
  const [issued] = await tx
    .select({
      highest: sql<number>`COALESCE(MAX(substring(${wasteDispatches.dispatchNumber} from '^WD-[0-9]{4}-([0-9]+)$')::int), 0)::int`,
      count: sql<number>`count(*)::int`,
    })
    .from(wasteDispatches)
    .where(eq(wasteDispatches.companyId, companyId));

  let seq = Math.max(Number(issued?.highest ?? 0), Number(issued?.count ?? 0)) + 1;
  const format = (n: number) => `WD-${year}-${String(n).padStart(4, "0")}`;
  for (let skips = 0; await numberTaken(tx, companyId, format(seq)); skips += 1) {
    if (skips >= MAX_COLLISION_SKIPS) throw new Error("No free waste dispatch number found");
    seq += 1;
  }
  return format(seq);
}

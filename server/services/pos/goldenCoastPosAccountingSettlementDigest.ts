import { and, eq } from "drizzle-orm";
import { accountingPostingRequests } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { digest, idempotencyKey, sourceId, type CashTarget } from "./goldenCoastPosAccountingResolveCashTarget";

type SettlementPayload = {
  companyId: number;
  parentCompanyId: number;
  locationId: number;
  saleDate: string;
  amount: string;
  payable: string;
  sourceCash: CashTarget;
  hadiCash: CashTarget;
  gcSalesCash: number;
  supplierPayable: number;
};

/** The digest that identifies this settlement, or the one it was first posted under when a sale is replayed. */
export async function resolveSettlementDigestTx(
  tx: DbTransaction,
  payload: SettlementPayload,
  {
    clientSaleId,
    revision,
    sourceNames,
    hadiNames,
  }: { clientSaleId: string; revision: string; sourceNames: string[]; hadiNames: string[] }
): Promise<string> {
  let settlementDigest = digest({
    ...payload,
    sourceCash: { kind: payload.sourceCash.kind, id: payload.sourceCash.id },
    hadiCash: { kind: payload.hadiCash.kind, id: payload.hadiCash.id },
  });
  // Preserve replay compatibility with historical digests that included names.
  // Match the exact stored source identity, never accept an arbitrary digest.
  const [prior] = await tx
    .select({ sourceId: accountingPostingRequests.sourceId })
    .from(accountingPostingRequests)
    .where(
      and(
        eq(accountingPostingRequests.companyId, payload.companyId),
        eq(
          accountingPostingRequests.idempotencyKey,
          idempotencyKey(payload.companyId, clientSaleId, revision, "gc_cash_transfer")
        )
      )
    )
    .limit(1);
  if (prior && prior.sourceId !== sourceId(clientSaleId, settlementDigest, revision, "gc_cash_transfer")) {
    let verified = false;
    for (const sourceName of sourceNames)
      for (const hadiName of hadiNames) {
        const candidate = digest({
          ...payload,
          sourceCash: { ...payload.sourceCash, name: sourceName },
          hadiCash: { ...payload.hadiCash, name: hadiName },
        });
        if (prior.sourceId === sourceId(clientSaleId, candidate, revision, "gc_cash_transfer")) {
          settlementDigest = candidate;
          verified = true;
        }
      }
    if (!verified) throw new Error("Golden Coast POS settlement identity changed; refusing a conflicting replay");
  }
  return settlementDigest;
}

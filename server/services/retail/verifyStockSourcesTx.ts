import type { DbTransaction } from "../../db";
import { verifySackCustodyTx } from "./retail-sack-custody/retailSackCustody";
import { assertPriorSackOffloadsTx } from "./retail-sack-custody/assertPriorSackOffloadsTx";
import { assertSubmittedSackAssetTx } from "./retail-sack-custody/assertSubmittedSackAssetTx";
import { type Sources } from "./recordTrackedMovementTx";

export async function verifyStockSourcesTx(tx: DbTransaction, companyId: number, sources: Sources) {
  for (const source of [...new Map(sources.map((s) => [s.id, s])).values()]) {
    await assertSubmittedSackAssetTx(tx, companyId, source.id, source.metadata, source.sack.receivingAccountId);
    await assertPriorSackOffloadsTx(tx, companyId, source.id, source.sack);
    await verifySackCustodyTx(tx, companyId, source.sack);
  }
}

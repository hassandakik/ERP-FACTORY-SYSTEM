// Extracted from ./balesCrudRoutes.ts
import { BaleStatusChangeRefusal } from "../../../services/factory/baleStatusPolicy";
import { recoverPurgedBaleRecordTx } from "../../../services/bale-reprint-and-settings/purgedBaleRecordRecovery";
import { reconstructLegacyMissingBaleTx } from "../../../services/bale-reprint-and-settings/legacyMissingBaleRecovery";
import { factoryBales } from "@shared/schema";

export async function recoverBaleRecord(
  tx: Parameters<typeof recoverPurgedBaleRecordTx>[0],
  input: {
    companyId: number;
    id: number;
    actorId: string | null;
    actorName: string;
    reason: string;
    bale: typeof factoryBales.$inferSelect | undefined;
    legacyReconstruction?: Parameters<typeof reconstructLegacyMissingBaleTx>[3];
  }
) {
  const { companyId, id, actorId, actorName, reason, bale, legacyReconstruction } = input;
  if (bale) {
    throw new BaleStatusChangeRefusal("The bale record already exists. Refresh the reference before continuing.", [
      { id, from: bale.status, to: bale.status },
    ]);
  }
  const archived = await recoverPurgedBaleRecordTx(tx, companyId, id, actorId || "unknown", actorName, reason);
  const recovered =
    archived ??
    (legacyReconstruction
      ? await reconstructLegacyMissingBaleTx(
          tx,
          companyId,
          id,
          legacyReconstruction,
          actorId || "unknown",
          actorName,
          reason
        )
      : null);
  return recovered ? { outcome: "recovered" as const, ...recovered } : { outcome: "missing" as const };
}

import { planLinkedNetRemovalTx } from "./planLinkedNetRemovalTx";
import { defined } from "@shared/defined";
import type { DbTransaction } from "../../db";
import { checkPartialReturnLedgerReadinessTx } from "./partialReturnLedgerTransitions";
import { assertAmendmentNoNegativeLayers } from "./partialReturnStockInverseTx";
import { qualifyPartialReturnReplay, type Diagnostic } from "./partialReturnReplayQualification";

import { safeAmendmentPrecheckCode } from "./partialReturnAmendmentRefusal";

type Stage = "ledger-readiness" | "stock-readiness";
export type AmendmentPreflight = { ok: true } | { ok: false; stage: Stage; code: string };

async function refusedStage(stage: Stage, check: () => Promise<void>): Promise<AmendmentPreflight> {
  try {
    await check();
    return { ok: true };
  } catch (error) {
    return { ok: false, stage, code: safeAmendmentPrecheckCode(error) };
  }
}

/** Runs on the existing scoped, read-only preview transaction. No permission or apply change. */
export async function checkPartialReturnAmendmentReadinessTx(
  tx: DbTransaction,
  diagnostic: Diagnostic,
  actorUserId: string
): Promise<AmendmentPreflight> {
  const ledger = await refusedStage("ledger-readiness", () =>
    checkPartialReturnLedgerReadinessTx(tx, diagnostic, actorUserId)
  );
  if (!ledger.ok) return ledger;
  if (diagnostic.accountingMode !== "periodic")
    return { ok: false, stage: "stock-readiness", code: "AMENDMENT_PERPETUAL_MODE_UNSUPPORTED" };
  return refusedStage("stock-readiness", async () => {
    qualifyPartialReturnReplay(diagnostic, "periodic");
    await planLinkedNetRemovalTx(tx, diagnostic);
    const locationId = defined(diagnostic.stock[0]?.image.locationId, "receipt location");
    await assertAmendmentNoNegativeLayers(tx, { companyId: diagnostic.companyIds[1], locationId }, diagnostic.stock);
  });
}

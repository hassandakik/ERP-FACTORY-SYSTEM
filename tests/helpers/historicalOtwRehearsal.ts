// Shared body of the "Historical OTW conversion disposable database rehearsal"
// cases, split from tests/properties-historical-otw-postgres.test.ts so each
// test file stays below the repository size backstop.
import { db } from "../../server/db";
import { loadTradeTx } from "../../server/services/intercompany/tradeSyncLoadTradeTx";
import { withRolledBackPool } from "./routedPoolClient";
import {
  convertHistoricalOtw,
  seedHistoricalOtwWorld,
  type HistoricalOtwMode,
  type HistoricalOtwOperation,
  type HistoricalOtwState,
} from "./historicalOtwRehearsalSetup";
import {
  rehearseHistoricalOtwCancellation,
  rehearseHistoricalPaymentReversal,
} from "./historicalOtwRehearsalSettlements";
import {
  rehearseHistoricalChargeEdit,
  rehearseHistoricalGoodsAdjustment,
  rehearseHistoricalIdentityEdit,
} from "./historicalOtwRehearsalEdits";
import { rehearseHistoricalOtwReceipt } from "./historicalOtwRehearsalReceipt";

export async function runHistoricalOtwRehearsal(mode: HistoricalOtwMode, operation: HistoricalOtwOperation) {
  await withRolledBackPool(async (client) => {
    const seed = await seedHistoricalOtwWorld(client, mode);
    await db.transaction(async (tx) => {
      const c = await convertHistoricalOtw(tx, seed);
      // Receipt is a separate lifecycle operation on the same canonical PO.
      // It must not recreate external liability or invent a periodic GIT journal.
      let state: HistoricalOtwState = {
        verifiedTrade: (await loadTradeTx(tx, c.trade.tradeId, false)).trade,
        expectedCost: "100.00",
        expectedQty: 1,
        expectedStockItemId: c.w.stockItemId,
      };
      if (operation === "payment-reverse") {
        await rehearseHistoricalPaymentReversal(tx, c, state);
        return;
      }
      if (operation === "adjust-receive") state = await rehearseHistoricalGoodsAdjustment(tx, c, state);
      if (operation === "charge-receive") state = await rehearseHistoricalChargeEdit(tx, c, state);
      if (operation === "identity-receive") state = await rehearseHistoricalIdentityEdit(tx, c, state);
      if (operation === "cancel") {
        await rehearseHistoricalOtwCancellation(tx, c, state);
        return;
      }
      await rehearseHistoricalOtwReceipt(tx, c, state, operation);
    });
  });
}

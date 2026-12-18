import { describe, it } from "vitest";
import { db } from "../server/db";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import {
  convertHistoricalOtw,
  initialRehearsalState,
  seedHistoricalOtw,
} from "./helpers/historicalOtwRehearsal/context";
import {
  rehearseAdjustReceive,
  rehearseCancel,
  rehearseChargeReceive,
  rehearseIdentityReceive,
  rehearsePaymentReverse,
} from "./helpers/historicalOtwRehearsal/preReceiptOperations";
import { buildHistoricalReceipt, rehearseLinkedReceipt } from "./helpers/historicalOtwRehearsal/linkedReceipt";
import { rehearseShortageHold } from "./helpers/historicalOtwRehearsal/shortageHold";

describe("Historical OTW conversion disposable database rehearsal", () => {
  it.each([
    ["direct-git", "receive"],
    ["periodic-supplier", "receive"],
    ["periodic-freight", "receive"],
    ["direct-git", "cancel"],
    ["periodic-supplier", "cancel"],
    ["periodic-freight", "cancel"],
    ["direct-git", "adjust-receive"],
    ["periodic-supplier", "adjust-receive"],
    ["periodic-freight", "adjust-receive"],
    ["direct-git", "charge-receive"],
    ["periodic-supplier", "charge-receive"],
    ["periodic-freight", "charge-receive"],
    ["periodic-supplier", "payment-reverse"],
    ["periodic-supplier", "identity-receive"],
    ["direct-git", "local-receive"],
    ["periodic-supplier", "local-receive"],
    ["periodic-freight", "local-receive"],
    ["periodic-supplier", "shortage-plan"],
    ["periodic-supplier", "old-hold-stock"],
    ["periodic-supplier", "reverse-receive"],
    ["periodic-supplier", "hold-after-consumption"],
  ] as const)(
    "preserves original canonical IDs, accounting basis and freight creditor (%s / %s)",
    async (mode, operation) => {
      await withRolledBackPool(async (client) => {
        const w = await createIntercompanyTradeWorld(client);
        const seed = await seedHistoricalOtw(w, mode);
        await db.transaction(async (tx) => {
          const ctx = { ...seed, ...(await convertHistoricalOtw(tx, seed)), tx };
          // Receipt is a separate lifecycle operation on the same canonical PO.
          // It must not recreate external liability or invent a periodic GIT journal.
          let state = await initialRehearsalState(ctx);
          if (operation === "payment-reverse") return rehearsePaymentReverse(ctx, state);
          if (operation === "adjust-receive") state = await rehearseAdjustReceive(ctx, state);
          if (operation === "charge-receive") state = await rehearseChargeReceive(ctx, state);
          if (operation === "identity-receive") state = await rehearseIdentityReceive(ctx, state);
          if (operation === "cancel") return rehearseCancel(ctx, state);
          const receipt = await buildHistoricalReceipt(ctx, state, operation);
          if (receipt.shortageTest) return rehearseShortageHold(ctx, state, operation, receipt);
          await rehearseLinkedReceipt(ctx, state, operation, receipt);
        });
      });
    },
    120000
  );
});

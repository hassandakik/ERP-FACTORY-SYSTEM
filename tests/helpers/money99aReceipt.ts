/** A linked receipt of an Excel import in the receiving company, and what a changed database makes the server refuse. */
import type { PoolClient } from "pg";
import { expect } from "vitest";

import { db } from "../../server/db";
import { applyInitialLinkedReceiptCorrectionTx } from "../../server/services/intercompany/applyInitialLinkedReceiptCorrectionTx";
import { bindLinkedReceiptCorrectionAdapters } from "../../server/services/intercompany/linkedReceiptCorrectionAdapters";
import { receiveLinkedTrade } from "../../server/services/intercompany/receipt";
import { restoreLinkedReceiptTx } from "../../server/services/intercompany/restoreLinkedReceiptTx";
import { createIntercompanyTradeWorld, type IntercompanyTradeWorld } from "./intercompanyTradeFixture";

type Adapters = ReturnType<typeof bindLinkedReceiptCorrectionAdapters>;

/** What `work` is refused with after `change`; both are undone. */
export async function refusal(
  w: IntercompanyTradeWorld,
  change: [string, unknown[]] | null,
  work: () => Promise<unknown>
) {
  let message = "accepted";
  await db
    .transaction(async () => {
      if (change) {
        await w.q("SET LOCAL session_replication_role = replica");
        expect((await w.q(`${change[0]} RETURNING 1 AS changed`, change[1])).length).toBeGreaterThan(0);
        await w.q("SET LOCAL session_replication_role = origin");
      }
      message = await work().then(
        () => "accepted",
        (error: unknown) => (error instanceof Error ? error.message : String(error))
      );
      throw new Error("undo");
    })
    .catch((error: unknown) => {
      if (!(error instanceof Error && error.message === "undo")) throw error;
    });
  return message;
}

export const stockOf = (w: IntercompanyTradeWorld, companyId: number) =>
  w.q("SELECT quantity::float8 AS quantity, total_value::float8 AS value FROM inventory WHERE company_id = $1", [
    companyId,
  ]);

/** A posted trade on its way to the receiving company, not received yet. */
export async function awaitingReceipt(client: PoolClient) {
  const w = await createIntercompanyTradeWorld(client);
  const trade = await w.trade("A");
  const companyId = w.destinationCompanyId;
  const locationId = await w.one("INSERT INTO locations(company_id,code,name) VALUES($1,$2,'Yard') RETURNING id", [
    companyId,
    `${w.tag}Y`,
  ]);
  const inventoryAccountId = await w.one(
    "INSERT INTO ledger_accounts(company_id,code,name,account_type) VALUES($1,'INVENTORY','Inventory','Asset') RETURNING id",
    [companyId]
  );
  const receive = (over: object = {}) =>
    receiveLinkedTrade(
      {
        tradeId: trade.tradeId,
        expectedVersion: 1,
        requestKey: `${w.tag}-receipt`,
        postingDate: "2026-06-20",
        locationId,
        inventoryAccountId,
        arrivalEvidence: "Gate pass 4411 signed",
        reason: "Container arrived",
        confirmPhysicalArrival: true,
        confirmNoAdditionalUnpostedCharges: true,
        ...over,
      },
      w.identity(companyId)
    );
  return { w, trade, companyId, locationId, inventoryAccountId, receive };
}

/** The same trade, received. `adapt` changes the storage ports the correction and the restoration use. */
export async function receivedFromExcel(client: PoolClient, adapt: (ports: Adapters) => Adapters = (ports) => ports) {
  const { w, companyId, receive } = await awaitingReceipt(client);
  const { receiptId } = await receive();
  const actor = { userId: w.userId, reason: "Wrong container was counted" };
  const suspend = (over: object = {}) =>
    db.transaction((tx) =>
      applyInitialLinkedReceiptCorrectionTx(
        tx,
        {
          companyId,
          receiptId,
          expectedVersion: 1,
          expectedPostingDate: "2026-06-20",
          action: "suspend",
          correctionDate: "2026-06-22",
          actor,
          ...over,
        },
        adapt(bindLinkedReceiptCorrectionAdapters(tx))
      )
    );
  const restore = (over: object = {}) =>
    db.transaction((tx) =>
      restoreLinkedReceiptTx(
        tx,
        { companyId, receiptId, expectedVersion: 2, postingDate: "2026-06-23", actor, ...over },
        adapt(bindLinkedReceiptCorrectionAdapters(tx))
      )
    );
  return { w, companyId, receiptId, suspend, restore };
}

/**
 * Approving stock transfer orders: a draft with charges keeps its charges and
 * moves no stock, the frozen workbook holds only complete positive
 * quantities, and a WhatsApp decision is all or nothing.
 */
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { describe, expect, it } from "vitest";
import { db } from "../server/db";
import { approveImmutableStockTransferRevision } from "../server/services/immutable-stock-transfer-revision-lifecycle/approveImmutableStockTransferRevision";
import {
  freezeApprovedStockTransferOrderWorkbookTx,
  validateApprovedOrderNoCostSnapshot,
} from "../server/services/shared/stockTransferOrderApprovedWorkbookSnapshot";
import { createStockTransferOrderApprovalDraft } from "../server/services/stock-transfer-order-whats-app-approval-batch/stockTransferOrderWhatsAppApprovalBatch";
import { executeStockTransferOrderWaBatch } from "../server/services/stock-transfer-order-whats-app-approval-worker/stockTransferOrderWhatsAppBatchExecution";
import { afterStatement } from "./helpers/money99bStock";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import { createStoWaFixture, STO_GROUP_CHAT, STO_PHONE } from "./helpers/stockTransferOrderWaFixture";
import { revisionWorld, transferQuantities, type RevisionWorld } from "./helpers/stockTransferRevisionWorld";

const CHARGE = {
  description: "Freight",
  debitAccountId: 1,
  creditAccountId: 2,
  amount: "7",
  currency: "USD",
  fxRateToUsd: "1",
  amountUsd: "7.00",
};

/** The world's transfer as an order that is still a draft carrying one freight charge. */
const chargedDraft = (
  work: (w: FactoryWorld, r: RevisionWorld) => Promise<void>,
  state: Record<string, unknown> = {}
) =>
  withFactoryWorld(async (w) => {
    const r = await revisionWorld(w);
    await w.q("UPDATE vouchers SET optional=true WHERE id=$1", [r.voucherId]);
    await w.q("UPDATE stock_transfer_vouchers SET inventory_applied=false, charge_lifecycle=$2::jsonb WHERE id=$1", [
      r.transferId,
      JSON.stringify({ status: "draft", revision: 1, charges: [CHARGE], lastJournalId: null, ...state }),
    ]);
    await work(w, r);
  });

async function revise(w: FactoryWorld, r: RevisionWorld, lines: [item: number, from: number, to: number][]) {
  const id = await w.one(
    "INSERT INTO stock_transfer_revisions(transfer_id,revision_number,status,created_by) VALUES($1,9,'pending',$2) RETURNING id",
    [r.transferId, w.userId]
  );
  for (const [item, from, to] of lines) {
    await w.q(
      `INSERT INTO stock_transfer_revision_items(revision_id,stock_item_id,stock_item_name,source_location_id,
         original_quantity,new_quantity,delta) VALUES($1,$2,'Item',$3,$4,$5,$6)`,
      [id, item, w.locationId, from, to, to - from]
    );
  }
  await w.client.query("SAVEPOINT before_review");
  return () => approveImmutableStockTransferRevision(w.companyId, id, w.userId);
}

const draftState = async (w: FactoryWorld, r: RevisionWorld) =>
  (await w.q("SELECT charge_lifecycle AS state FROM stock_transfer_vouchers WHERE id=$1", [r.transferId]))[0].state;
const stock = (w: FactoryWorld) =>
  w.q("SELECT location_id, stock_item_id, quantity, total_value FROM inventory WHERE company_id=$1 ORDER BY id", [
    w.companyId,
  ]);

describe("revising an order that is still a draft with charges", () => {
  it("changes the lines, keeps the charges in the draft and moves no stock", () =>
    chargedDraft(async (w, r) => {
      const before = await stock(w);
      const approve = await revise(w, r, [[r.itemA, 4, 6]]);
      expect(await approve()).toMatchObject({ transition: "approved" });
      expect(await transferQuantities(w, r.transferId)).toEqual([6, 2]);
      expect(await draftState(w, r)).toMatchObject({ status: "draft", revision: 2, charges: [{ amountUsd: "7.00" }] });
      expect(await stock(w)).toEqual(before);
    }));

  it("is refused when it would leave the charges without any item", () =>
    chargedDraft(async (w, r) => {
      const approve = await revise(w, r, [
        [r.itemA, 4, 0],
        [r.itemB, 2, 0],
      ]);
      await expect(approve()).rejects.toThrow("A charged draft needs at least one item.");
      expect(await transferQuantities(w, r.transferId)).toEqual([4, 2]);
    }));

  it("is refused once the charges are no longer a draft", () =>
    chargedDraft(
      async (w, r) => {
        const approve = await revise(w, r, [[r.itemA, 4, 6]]);
        await expect(approve()).rejects.toThrow("Only unposted optional orders with draft charges can be revised.");
        expect(await transferQuantities(w, r.transferId)).toEqual([4, 2]);
      },
      { status: "posted" }
    ));
});

describe("the approved order workbook", () => {
  const snapshot = {
    companyName: "Company",
    destinationName: "Shop",
    transferDate: "2026-05-04",
    batchKey: randomUUID(),
    orderNumbers: ["STO-1"],
    items: [{ stockItemName: "Sacks", sourceLocationName: "Yard", quantity: 5 }],
  };

  it("needs its header, an order and only positive quantities", () => {
    expect(validateApprovedOrderNoCostSnapshot(snapshot)).toEqual(snapshot);
    for (const change of [{ companyName: "" }, { transferDate: "4 May" }, { orderNumbers: [] }, { items: [] }])
      expect(() => validateApprovedOrderNoCostSnapshot({ ...snapshot, ...change })).toThrow(/missing required/);
    for (const quantity of [0, -1, Number.NaN, 1_000_000_001])
      expect(() =>
        validateApprovedOrderNoCostSnapshot({ ...snapshot, items: [{ ...snapshot.items[0], quantity }] })
      ).toThrow(/invalid quantity data/);
  });

  it("is refused for a foreign destination and orders outside the batch", () =>
    withFactoryWorld(async (w) => {
      const freeze = (destinationLocationId: number, transferIds: number[]) =>
        db.transaction((tx) =>
          freezeApprovedStockTransferOrderWorkbookTx(tx, {
            companyId: w.companyId,
            batchId: 2_000_000_000,
            batchKey: snapshot.batchKey,
            destinationLocationId,
            transferIds,
          })
        );
      await expect(freeze(2_000_000_000, [1])).rejects.toThrow("Company or destination no longer exists.");
      await expect(freeze(w.locationId, [1])).rejects.toThrow("Approved orders do not match the selected batch.");
    }));
});

describe("a WhatsApp decision on a batch of orders", () => {
  /** One requested batch whose group answered DONE or DECLINE. */
  const decided = (
    type: "done_received" | "decline_received",
    work: (client: PoolClient, batchId: number, state: () => Promise<unknown>) => Promise<void>
  ) =>
    withRolledBackPool(async (client) => {
      const fx = await createStoWaFixture("money99bsto");
      await fx.configure();
      const order = await fx.addOrder();
      await client.query(
        `INSERT INTO stock_transfer_revision_items(revision_id,stock_item_id,stock_item_name,source_location_id,
           original_quantity,new_quantity,delta) VALUES($1,$2,'Sacks',$3,5,5,0)`,
        [order.revisionId, fx.stockItemId, fx.sourceId]
      );
      const { batchId } = await createStockTransferOrderApprovalDraft({
        companyId: fx.companyId,
        destinationLocationId: fx.destinationId,
        transferIds: [order.transferId],
        actorUserId: "tester",
      });
      await client.query(
        `UPDATE stock_transfer_order_approval_batches SET status='requested', requested_at=now(),
           whatsapp_instance_id='inst-1', request_message_id='REQ-1' WHERE id=$1`,
        [batchId]
      );
      await client.query(
        `INSERT INTO stock_transfer_order_approval_events(company_id,batch_id,event_type,sender_chat_id,
           provider_message_id,whatsapp_instance_id,approval_group_chat_id,details)
         VALUES($1,$2,$3,$4,'MSG-1','inst-1',$5,'{"quotedMessageId":"REQ-1"}')`,
        [fx.companyId, batchId, type, `${STO_PHONE.slice(1)}@c.us`, STO_GROUP_CHAT]
      );
      const state = async () =>
        (
          await client.query(
            `SELECT r.status AS revision,
                    (SELECT count(*)::int FROM stock_transfer_order_approval_deliveries WHERE batch_id=$2) AS deliveries
               FROM stock_transfer_revisions r WHERE r.id=$1`,
            [order.revisionId, batchId]
          )
        ).rows[0];
      await work(client, batchId, state);
    });

  it("approves nothing when the recipient frozen with the request is gone", () =>
    decided("done_received", async (client, batchId, state) => {
      await client.query("SET LOCAL session_replication_role = replica");
      await client.query(
        "UPDATE stock_transfer_order_approval_events SET details=details - 'destinationRecipientChatId' WHERE batch_id=$1 AND event_type='draft_created'",
        [batchId]
      );
      await client.query("SET LOCAL session_replication_role = origin");
      const result = await executeStockTransferOrderWaBatch(batchId).catch((error: unknown) => error);
      expect(JSON.stringify(result) + String(result)).toMatch(/STO_WA_DESTINATION_CHANGED|recipient missing/);
      expect(await state()).toEqual({ revision: "pending", deliveries: 0 });
    }));

  it.each(["done_received", "decline_received"] as const)(
    "changes no order when the batch was closed by another writer meanwhile (%s)",
    (type) =>
      decided(type, async (client, batchId, state) => {
        const stop = afterStatement({ client }, /INSERT INTO "?audit_log/i, () =>
          client.query(
            "UPDATE stock_transfer_order_approval_batches SET status='cancelled', updated_at=now() WHERE id=$1",
            [batchId]
          )
        );
        const result = await executeStockTransferOrderWaBatch(batchId).catch((error: unknown) => error);
        stop();
        expect(JSON.stringify(result) + String(result)).toMatch(/STO_WA_BATCH_STALE|changed concurrently/);
        expect(await state()).toEqual({ revision: "pending", deliveries: 0 });
      })
  );
});

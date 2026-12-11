/**
 * The GREEN API Stock Transfer Order approval webhook through the real HTTP app,
 * without any ERP session: a dedicated bearer secret is the only credential, a
 * cross-site provider callback is not refused by the origin guard, and the
 * route answers before any human login or tenant boundary. A verified DONE
 * quoting the request from the authorized phone stages exactly one decision and
 * queues execution, but approves nothing itself; redeliveries and a later
 * DECLINE are duplicates; an unauthorized sender, another instance and a batch
 * whose orders changed are refused (the last one turns the batch stale).
 * Data is committed in its own company and removed afterwards.
 */
import { randomUUID } from "node:crypto";
import request from "supertest";
import type express from "express";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const INSTANCE = "7103000001";
const wa = vi.hoisted(() => ({ settings: vi.fn() }));
const worker = vi.hoisted(() => ({ queue: vi.fn() }));
vi.mock("../server/services/whatsappService", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../server/services/whatsappService")>()),
  getWaSettings: wa.settings,
}));
vi.mock("../server/services/stock-transfer-order-whats-app-approval-worker/stockTransferOrderWhatsAppApprovalWorker", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../server/services/stock-transfer-order-whats-app-approval-worker/stockTransferOrderWhatsAppApprovalWorker")>()),
  queueStockTransferOrderWaDecision: worker.queue,
}));

import { pool } from "../server/db";
import { createStockTransferOrderApprovalDraft } from "../server/services/stock-transfer-order-whats-app-approval-batch/stockTransferOrderWhatsAppApprovalBatch";
import { closeTestServer, setupTestApp } from "./setup";
import {
  createStoWaFixture,
  STO_GROUP_CHAT,
  STO_PHONE,
  type StoWaFixture,
} from "./helpers/stockTransferOrderWaFixture";

const PATH = "/api/stock-transfer-order/wa-approval/webhook";
const TOKEN = "w".repeat(48);
const SENDER = `${STO_PHONE.slice(1)}@c.us`;
const savedToken = process.env.STO_WA_GREEN_API_WEBHOOK_TOKEN;
let app: express.Express;
let fx: StoWaFixture;

type Requested = { batchId: number; transferId: number; revisionId: number; requestMessageId: string };

async function requestedBatch(): Promise<Requested> {
  const order = await fx.addOrder();
  const draft = await createStockTransferOrderApprovalDraft({
    companyId: fx.companyId,
    destinationLocationId: fx.destinationId,
    transferIds: [order.transferId],
    actorUserId: "tester",
  });
  const requestMessageId = randomUUID().replace(/-/g, "").toUpperCase();
  await pool.query(
    `UPDATE stock_transfer_order_approval_batches
        SET status='requested', requested_at=now(), whatsapp_instance_id=$3, request_message_id=$4
      WHERE company_id=$1 AND id=$2`,
    [fx.companyId, draft.batchId, INSTANCE, requestMessageId]
  );
  return {
    batchId: draft.batchId,
    transferId: order.transferId,
    revisionId: Number(order.revisionId),
    requestMessageId,
  };
}

function reply(batch: Requested, text: string, overrides: { sender?: string; instance?: string } = {}) {
  return {
    typeWebhook: "incomingMessageReceived",
    instanceData: {
      idInstance: Number(overrides.instance ?? INSTANCE),
      wid: "96170999999@c.us",
      typeInstance: "whatsapp",
    },
    timestamp: 1794400000,
    idMessage: randomUUID().replace(/-/g, "").toUpperCase(),
    senderData: { chatId: STO_GROUP_CHAT, sender: overrides.sender ?? SENDER, senderName: "Supervisor" },
    messageData: {
      typeMessage: "textMessage",
      textMessageData: { textMessage: text },
      quotedMessage: { stanzaId: batch.requestMessageId, participant: "96170999999@c.us" },
    },
  };
}

const post = (body: unknown, bearer: string | null = TOKEN) => {
  const call = request(app)
    .post(PATH)
    .set("Origin", "https://green-api.example")
    .send(body as object);
  return bearer === null ? call : call.set("Authorization", `Bearer ${bearer}`);
};

async function decisionEvents(batchId: number) {
  const { rows } = await pool.query(
    `SELECT event_type, details FROM stock_transfer_order_approval_events
      WHERE batch_id=$1 AND event_type NOT IN ('draft_created') ORDER BY id`,
    [batchId]
  );
  return rows as Array<{ event_type: string; details: Record<string, unknown> }>;
}

async function state(batch: Requested) {
  const { rows } = await pool.query(
    `SELECT b.status AS batch, r.status AS revision,
            (SELECT bool_and(reservation_active) FROM stock_transfer_order_approval_batch_items i WHERE i.batch_id=b.id) AS reserved
       FROM stock_transfer_order_approval_batches b, stock_transfer_revisions r
      WHERE b.id=$1 AND r.id=$2`,
    [batch.batchId, batch.revisionId]
  );
  return rows[0] as { batch: string; revision: string; reserved: boolean };
}

beforeAll(async () => {
  app = await setupTestApp();
  fx = await createStoWaFixture("stowh");
  await fx.configure();
}, 60_000);
beforeEach(() => {
  process.env.STO_WA_GREEN_API_WEBHOOK_TOKEN = TOKEN;
  wa.settings.mockReset().mockResolvedValue({ enabled: true, instanceId: INSTANCE, apiToken: "tok" });
  worker.queue.mockReset();
});
afterEach(() => {
  if (savedToken === undefined) delete process.env.STO_WA_GREEN_API_WEBHOOK_TOKEN;
  else process.env.STO_WA_GREEN_API_WEBHOOK_TOKEN = savedToken;
});
afterAll(async () => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL session_replication_role = replica");
    await client.query(
      `DELETE FROM stock_transfer_revision_items WHERE revision_id IN (
         SELECT r.id FROM stock_transfer_revisions r JOIN stock_transfer_vouchers t ON t.id=r.transfer_id
           JOIN vouchers v ON v.id=t.voucher_id WHERE v.company_id=$1)`,
      [fx.companyId]
    );
    await client.query("COMMIT");
  } finally {
    client.release();
  }
  await fx?.cleanup();
  closeTestServer();
}, 60_000);

describe("STO WhatsApp approval webhook ingress", () => {
  it("needs only the dedicated bearer secret: no session, no origin, no tenant", async () => {
    const batch = await requestedBatch();
    delete process.env.STO_WA_GREEN_API_WEBHOOK_TOKEN;
    expect((await post(reply(batch, "DONE"))).body).toEqual({ code: "STO_WA_WEBHOOK_NOT_CONFIGURED" });
    process.env.STO_WA_GREEN_API_WEBHOOK_TOKEN = TOKEN;

    for (const bearer of [null, "x".repeat(48)]) {
      const refused = await post(reply(batch, "DONE"), bearer);
      expect([refused.status, refused.body]).toEqual([401, { code: "STO_WA_WEBHOOK_UNAUTHORIZED" }]);
    }
    // Ordinary chat traffic is acknowledged and ignored, without a session.
    const chatter = await post(reply(batch, "thanks"));
    expect([chatter.status, chatter.body]).toEqual([200, { accepted: false, outcome: "ignored" }]);
    expect(chatter.headers["cache-control"]).toBe("no-store");
    expect(await decisionEvents(batch.batchId)).toEqual([]);
  });

  it("stages one DONE, queues execution and approves nothing itself; redeliveries and DECLINE are duplicates", async () => {
    const batch = await requestedBatch();
    const done = await post(reply(batch, " done "));
    expect(done.status, done.text).toBe(200);
    expect(done.body).toEqual({
      accepted: true,
      decisionRecorded: true,
      approvalExecuted: false,
      executionQueued: true,
      batchId: batch.batchId,
      command: "DONE",
    });
    expect(worker.queue).toHaveBeenCalledWith(batch.batchId);
    expect(await state(batch)).toEqual({ batch: "requested", revision: "pending", reserved: true });

    for (const text of ["DONE", "DECLINE"]) {
      const again = await post(reply(batch, text));
      expect(again.body).toEqual({ accepted: false, outcome: "duplicate" });
    }
    const events = await decisionEvents(batch.batchId);
    expect(events.map((event) => event.event_type)).toEqual(["done_received"]);
    expect(events[0].details).toMatchObject({ command: "DONE", quotedMessageId: batch.requestMessageId });
    expect(worker.queue).toHaveBeenCalledTimes(1);
  });

  it("records an unauthorized sender as ignored evidence and ignores another instance", async () => {
    const batch = await requestedBatch();
    const stranger = await post(reply(batch, "DONE", { sender: "243899999999@c.us" }));
    expect(stranger.body).toEqual({ accepted: false, outcome: "ignored" });
    const other = await post(reply(batch, "DONE", { instance: "7109999999" }));
    expect(other.body).toEqual({ accepted: false, outcome: "ignored" });
    const events = await decisionEvents(batch.batchId);
    expect(events).toEqual([
      expect.objectContaining({ event_type: "ignored", details: { reason: "unauthorized_sender_or_config_changed" } }),
    ]);
    expect(await state(batch)).toEqual({ batch: "requested", revision: "pending", reserved: true });
    expect(worker.queue).not.toHaveBeenCalled();
  });

  it("ignores a reply that quotes another message and refuses once the approval settings changed", async () => {
    const batch = await requestedBatch();
    const unquoted = await post(reply({ ...batch, requestMessageId: "0".repeat(32) }, "DONE"));
    expect(unquoted.body).toEqual({ accepted: false, outcome: "ignored" });
    expect(await decisionEvents(batch.batchId)).toEqual([]);

    await pool.query(
      `UPDATE stock_transfer_order_approval_settings SET authorized_phone_e164='+243899999999', updated_at=now() WHERE company_id=$1`,
      [fx.companyId]
    );
    try {
      const changed = await post(reply(batch, "DONE"));
      expect(changed.body).toEqual({ accepted: false, outcome: "ignored" });
      expect((await decisionEvents(batch.batchId)).map((event) => event.event_type)).toEqual(["ignored"]);
    } finally {
      await fx.configure({ recipient: false });
    }
    expect(worker.queue).not.toHaveBeenCalled();
  });

  it("turns a batch whose order changed after the request stale instead of accepting the decision", async () => {
    const batch = await requestedBatch();
    await pool.query(`UPDATE stock_transfer_items SET quantity='9.000' WHERE transfer_id=$1`, [batch.transferId]);
    const stale = await post(reply(batch, "DONE"));
    expect(stale.body).toEqual({ accepted: false, outcome: "stale" });
    expect(await state(batch)).toEqual({ batch: "stale", revision: "pending", reserved: false });
    expect((await decisionEvents(batch.batchId)).map((event) => event.event_type)).toEqual(["request_stale"]);
    expect(worker.queue).not.toHaveBeenCalled();
  });
});

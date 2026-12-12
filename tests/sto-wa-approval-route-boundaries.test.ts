/**
 * Stock Transfer Order WhatsApp approval routes through the real HTTP app, one
 * rolled-back company per test (GREEN API mocked at the whatsappService
 * boundary). Pins what the request suite does not:
 * - only saved Stock Transfer Orders of this company and destination with a
 *   pending revision are offered, and a reserved order is marked;
 * - historical orders are enrolled only by an administrator who explicitly
 *   confirms, only when they are labelled orders, and nothing else changes;
 * - a request cannot be cancelled once a DONE/DECLINE was received, and the
 *   recent list reports the decision and the reviewer;
 * - delivery review and reconciliation are administrator-only, scoped to the
 *   active company, and never touch the order, its revision or its stock lines;
 * - a database refusal while freezing the request answers with the stage and
 *   SQLSTATE only, sends nothing and leaves no live batch.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const wa = vi.hoisted(() => ({ settings: vi.fn(), state: vi.fn(), chats: vi.fn(), sendApproval: vi.fn() }));
const draft = vi.hoisted(() => ({ failWith: null as null | Error }));
const delivery = vi.hoisted(() => ({ queue: vi.fn() }));
vi.mock("../server/services/whatsappService", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../server/services/whatsappService")>()),
  getWaSettings: wa.settings,
  getStrictGreenMainInstanceState: wa.state,
  fetchStrictGreenMainChats: wa.chats,
  sendStockTransferOrderApprovalRequest: wa.sendApproval,
}));
vi.mock("../server/services/stock-transfer-order-whats-app-approval-batch/stockTransferOrderWhatsAppApprovalBatch", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../server/services/stock-transfer-order-whats-app-approval-batch/stockTransferOrderWhatsAppApprovalBatch")>();
  return {
    ...actual,
    createStockTransferOrderApprovalDraft: (
      ...args: Parameters<typeof actual.createStockTransferOrderApprovalDraft>
    ) => (draft.failWith ? Promise.reject(draft.failWith) : actual.createStockTransferOrderApprovalDraft(...args)),
  };
});
vi.mock("../server/services/stock-transfer-order-wa-delivery-worker/stockTransferOrderWaDeliveryWorker", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../server/services/stock-transfer-order-wa-delivery-worker/stockTransferOrderWaDeliveryWorker")>()),
  queueStockTransferOrderWaDeliveries: delivery.queue,
}));

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const GROUP = "120363000000000888@g.us";
const PHONE = "+243810000888";
const DEST_CHAT = "243810000888@c.us";
const BASE = "/api/stock-transfer-order/wa-approval";
const ENV = {
  STO_WA_PRODUCTION_ACTIVATED: "true",
  STO_WA_APPROVAL_EXECUTION_ENABLED: "true",
  STO_WA_DELIVERY_ENABLED: "true",
  ENABLE_SCHEDULERS: "true",
  STO_WA_GREEN_API_WEBHOOK_TOKEN: "t".repeat(40),
};
const saved = Object.fromEntries(Object.keys(ENV).map((key) => [key, process.env[key]]));

beforeEach(() => {
  Object.assign(process.env, ENV);
  draft.failWith = null;
  delivery.queue.mockReset();
  wa.settings.mockReset().mockResolvedValue({ enabled: true, instanceId: "1101", apiToken: "tok" });
  wa.state.mockReset().mockResolvedValue("authorized");
  wa.chats.mockReset().mockResolvedValue([{ id: GROUP }]);
  wa.sendApproval.mockReset().mockResolvedValue({ outcome: "accepted", instanceId: "1101", idMessage: "BAE5-9" });
});
afterEach(() => {
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

type Seed = { destinationId: number; otherDestinationId: number; itemId: number };

async function seed(w: FactoryWorld): Promise<Seed> {
  const location = (suffix: string, name: string) =>
    w.one(`INSERT INTO locations (company_id, code, name) VALUES ($1, $2, $3) RETURNING id`, [
      w.companyId,
      `${w.tag}${suffix}`,
      name,
    ]);
  const destinationId = await location("D", "Depot");
  const otherDestinationId = await location("E", "Elsewhere");
  const itemId = await w.one(
    `INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, $2, 'Sacks', 'PCS') RETURNING id`,
    [w.companyId, `${w.tag}I`]
  );
  await w.q(`INSERT INTO stock_transfer_export_wa_groups (company_id, name, chat_id) VALUES ($1, 'Approvers', $2)`, [
    w.companyId,
    GROUP,
  ]);
  await w.q(
    `INSERT INTO stock_transfer_order_approval_settings (company_id, enabled, approval_group_chat_id, authorized_phone_e164)
     VALUES ($1, true, $2, $3)`,
    [w.companyId, GROUP, PHONE]
  );
  await w.q(
    `INSERT INTO stock_transfer_order_destination_recipients (company_id, destination_location_id, chat_id, enabled)
     VALUES ($1, $2, $3, true)`,
    [w.companyId, destinationId, DEST_CHAT]
  );
  return { destinationId, otherDestinationId, itemId };
}

let orderSeq = 0;
async function order(
  w: FactoryWorld,
  s: Seed,
  { origin = "stock_transfer_order", destination = s.destinationId, description = "", revision = true } = {}
) {
  orderSeq += 1;
  const voucherId = await w.one(
    `INSERT INTO vouchers (company_id, voucher_type, voucher_number, voucher_date, total_amount, description)
     VALUES ($1, 'Stock Transfer', $2, '2026-03-01', 0, $3) RETURNING id`,
    [w.companyId, `${w.tag}-T${orderSeq}`, description]
  );
  const transferId = await w.one(
    `INSERT INTO stock_transfer_vouchers (voucher_id, source_location_id, destination_location_id, workflow_origin)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [voucherId, w.locationId, destination, origin]
  );
  await w.q(
    `INSERT INTO stock_transfer_items (transfer_id, stock_item_id, source_location_id, quantity, rate, total_amount)
     VALUES ($1, $2, $3, '5.000', '2.00', '10.00')`,
    [transferId, s.itemId, w.locationId]
  );
  if (revision) {
    const revisionId = await w.one(
      `INSERT INTO stock_transfer_revisions (transfer_id, revision_number, status, payload_hash)
       VALUES ($1, 1, 'pending', $2) RETURNING id`,
      [transferId, "a".repeat(64)]
    );
    await w.q(
      `INSERT INTO stock_transfer_revision_items (revision_id, stock_item_id, stock_item_name, source_location_id,
         original_quantity, new_quantity, delta) VALUES ($1, $2, 'Sacks', $3, 5, 7, 2)`,
      [revisionId, s.itemId, w.locationId]
    );
  }
  return transferId;
}

/** The order rows the approval workflow must never change. */
const orderState = (w: FactoryWorld, transferId: number) =>
  w.q(
    `SELECT t.workflow_origin, v.total_amount, v.deleted_at,
            (SELECT json_agg(json_build_object('q', quantity, 'r', rate) ORDER BY id) FROM stock_transfer_items WHERE transfer_id = t.id) AS lines,
            (SELECT json_agg(status ORDER BY id) FROM stock_transfer_revisions WHERE transfer_id = t.id) AS revisions
       FROM stock_transfer_vouchers t JOIN vouchers v ON v.id = t.voucher_id WHERE t.id = $1`,
    [transferId]
  );

async function requested(w: FactoryWorld, s: Seed) {
  const transferId = await order(w, s);
  const res = await w.agent
    .post(`${BASE}/requests`)
    .send({ destinationLocationId: s.destinationId, transferIds: [transferId] });
  expect(res.status, res.text).toBe(200);
  return { transferId, batchId: Number(res.body.batchId) };
}

describe("eligible orders", () => {
  it("offers only this company's saved orders for the destination with a pending revision", () =>
    withFactoryWorld(async (w) => {
      const s = await seed(w);
      const offered = await order(w, s);
      await order(w, s, { origin: "stock_transfer" });
      await order(w, s, { destination: s.otherDestinationId });
      await order(w, s, { revision: false });
      const list = async () =>
        (await w.agent.get(`${BASE}/eligible`).query({ destinationId: s.destinationId })).body.orders as Array<{
          transferId: number;
          reserved: boolean;
          pendingRevisions: number;
        }>;
      expect(await list()).toEqual([
        expect.objectContaining({ transferId: offered, pendingRevisions: 1, reserved: false }),
      ]);
      expect((await w.agent.get(`${BASE}/eligible`)).status).toBe(400);

      await w.agent.post(`${BASE}/requests`).send({ destinationLocationId: s.destinationId, transferIds: [offered] });
      expect((await list())[0]).toMatchObject({ transferId: offered, reserved: true });
    }));
});

describe("historical order enrolment", () => {
  it("enrols only confirmed, labelled historical orders, by an administrator, changing nothing else", () =>
    withFactoryWorld(async (w) => {
      const s = await seed(w);
      const labelled = await order(w, s, { origin: "stock_transfer", description: "Stock Transfer Order - Depot" });
      const plain = await order(w, s, { origin: "stock_transfer", description: "Weekly move" });
      const before = await orderState(w, labelled);

      const legacy = await w.agent.get(`${BASE}/legacy`).query({ destinationId: s.destinationId });
      expect(legacy.body.orders.map((o: { transferId: number }) => o.transferId)).toEqual([labelled]);

      const manager = await w.agentFor("Manager");
      expect((await manager.get(`${BASE}/legacy`).query({ destinationId: s.destinationId })).status).toBe(403);
      const enrol = (body: object, agent = w.agent) => agent.post(`${BASE}/enroll-legacy`).send(body);
      expect((await enrol({ destinationLocationId: s.destinationId, transferIds: [labelled] }, manager)).status).toBe(
        403
      );
      expect((await enrol({ destinationLocationId: s.destinationId, transferIds: [labelled] })).status).toBe(400);
      const mixed = await enrol({
        destinationLocationId: s.destinationId,
        transferIds: [labelled, plain],
        acknowledge: true,
      });
      expect(mixed.status).toBe(409);
      expect((await orderState(w, labelled))[0].workflow_origin).toBe("stock_transfer");

      const ok = await enrol({ destinationLocationId: s.destinationId, transferIds: [labelled], acknowledge: true });
      expect([ok.status, ok.body]).toEqual([200, { ok: true, enrolled: 1 }]);
      expect(await orderState(w, labelled)).toEqual([{ ...before[0], workflow_origin: "stock_transfer_order" }]);
      expect((await orderState(w, plain))[0].workflow_origin).toBe("stock_transfer");
    }));
});

describe("decided requests", () => {
  it("refuses to cancel after a DONE was received and reports the decision and reviewer", () =>
    withFactoryWorld(async (w) => {
      const s = await seed(w);
      const { batchId } = await requested(w, s);
      await w.q(
        `INSERT INTO stock_transfer_order_approval_events (company_id, batch_id, event_type, provider_message_id)
         VALUES ($1, $2, 'done_received', 'MSG-DONE-1')`,
        [w.companyId, batchId]
      );
      await w.q(
        `UPDATE stock_transfer_order_approval_batches SET reviewed_by_phone_e164 = $2, reviewed_at = now() WHERE id = $1`,
        [batchId, PHONE]
      );
      const cancel = await w.agent.post(`${BASE}/requests/${batchId}/cancel`);
      expect([cancel.status, cancel.body.message]).toEqual([409, "This approval request cannot be cancelled."]);
      const recent = await w.agent.get(`${BASE}/recent`);
      expect(recent.body.batches).toEqual([
        expect.objectContaining({
          id: String(batchId),
          status: "done_received",
          reviewedByPhone: PHONE,
          orderCount: 1,
        }),
      ]);
    }));
});

describe("delivery review and reconciliation", () => {
  async function approvedWithDeliveries(w: FactoryWorld, s: Seed) {
    const { batchId, transferId } = await requested(w, s);
    await w.q(
      `INSERT INTO stock_transfer_order_approval_events (company_id, batch_id, event_type, provider_message_id)
       VALUES ($1, $2, 'done_received', 'MSG-DONE-2')`,
      [w.companyId, batchId]
    );
    await w.q(
      `UPDATE stock_transfer_order_approval_batches SET status = 'approved', reviewed_at = now() WHERE id = $1`,
      [batchId]
    );
    for (const [kind, chat, status] of [
      ["approval_group", GROUP, "accepted"],
      ["destination", DEST_CHAT, "uncertain"],
    ]) {
      await w.q(
        `INSERT INTO stock_transfer_order_approval_deliveries
           (company_id, batch_id, recipient_kind, recipient_chat_id, status, provider_message_id, attempt_count)
         VALUES ($1, $2, $3, $4, $5, $6, 1)`,
        [w.companyId, batchId, kind, chat, status, status === "accepted" ? "GRP-MSG-1" : null]
      );
    }
    return { batchId, transferId };
  }

  it("is administrator-only and scoped to the active company", () =>
    withFactoryWorld(async (w) => {
      const s = await seed(w);
      const { batchId } = await approvedWithDeliveries(w, s);
      const manager = await w.agentFor("Manager");
      expect((await manager.get(`${BASE}/requests/${batchId}/deliveries`)).status).toBe(403);
      expect((await manager.post(`${BASE}/requests/${batchId}/deliveries/destination/reconcile`).send({})).status).toBe(
        403
      );

      const review = await w.agent.get(`${BASE}/requests/${batchId}/deliveries`);
      expect(review.status, review.text).toBe(200);
      expect(review.body).toMatchObject({
        batch: { status: "approved", destinationName: "Depot" },
        deliveryEnabled: true,
      });
      expect(
        review.body.deliveries.map((d: { recipientKind: string; status: string }) => [d.recipientKind, d.status])
      ).toEqual([
        ["approval_group", "accepted"],
        ["destination", "uncertain"],
      ]);

      // Another company's approved batch is not found from this company.
      const otherCompany = await w.one(
        `INSERT INTO companies (code, name) VALUES ($1::varchar, $1::text) RETURNING id`,
        [`${w.tag}X`]
      );
      const otherDestination = await w.one(
        `INSERT INTO locations (company_id, code, name) VALUES ($1, $2, 'Far') RETURNING id`,
        [otherCompany, `${w.tag}XD`]
      );
      const foreignBatch = await w.one(
        `INSERT INTO stock_transfer_order_approval_batches
           (company_id, destination_location_id, approval_group_chat_id, authorized_phone_e164, created_by, status)
         VALUES ($1, $2, $3, $4, 'tester', 'approved') RETURNING id`,
        [otherCompany, otherDestination, GROUP, PHONE]
      );
      expect((await w.agent.get(`${BASE}/requests/${foreignBatch}/deliveries`)).status).toBe(404);
      const bad = await w.agent.post(`${BASE}/requests/${batchId}/deliveries/sideways/reconcile`).send({});
      expect(bad.status).toBe(400);
    }));

  it("verifies an uncertain delivery without touching the order, and queues an authorized retry", () =>
    withFactoryWorld(async (w) => {
      const s = await seed(w);
      const { batchId, transferId } = await approvedWithDeliveries(w, s);
      const before = await orderState(w, transferId);
      const evidence = {
        reason: "Checked the destination chat and the GREEN API journal for this batch.",
        checkedWhatsApp: true,
        checkedProvider: true,
      };
      const verified = await w.agent
        .post(`${BASE}/requests/${batchId}/deliveries/destination/reconcile`)
        .send({ ...evidence, action: "verify_delivered", expectedStatus: "uncertain", confirmedDelivered: true });
      expect(verified.status, verified.text).toBe(200);
      expect(verified.body.status).toBe("verified");
      expect(delivery.queue).not.toHaveBeenCalled();
      expect(await orderState(w, transferId)).toEqual(before);

      await w.q(
        `UPDATE stock_transfer_order_approval_deliveries SET status = 'failed', provider_message_id = NULL
          WHERE batch_id = $1 AND recipient_kind = 'approval_group'`,
        [batchId]
      );
      const retry = await w.agent.post(`${BASE}/requests/${batchId}/deliveries/approval_group/reconcile`).send({
        ...evidence,
        action: "authorize_retry",
        expectedStatus: "failed",
        confirmedNotDelivered: true,
        acknowledgeDuplicateRisk: true,
      });
      expect(retry.status, retry.text).toBe(200);
      expect(retry.body.status).toBe("pending");
      expect(delivery.queue).toHaveBeenCalledWith(batchId);
      expect(await orderState(w, transferId)).toEqual(before);
      const events = await w.agent.get(`${BASE}/requests/${batchId}/deliveries`);
      expect(events.body.events.map((e: { eventType: string }) => e.eventType)).toEqual([
        "delivery_manual_retry",
        "delivery_manually_verified",
      ]);
    }));
});

describe("database refusal while freezing a request", () => {
  it("answers with the stage and SQLSTATE only, sends nothing and leaves no live batch", () =>
    withFactoryWorld(async (w) => {
      const s = await seed(w);
      const transferId = await order(w, s);
      draft.failWith = Object.assign(new Error("Failed query: SELECT secret FROM somewhere"), {
        cause: { code: "42804", table: "stock_transfer_items" },
        stoApprovalStep: "read_current_stock_transfer_lines",
      });
      const res = await w.agent
        .post(`${BASE}/requests`)
        .send({ destinationLocationId: s.destinationId, transferIds: [transferId] });
      expect(res.status).toBe(500);
      expect(res.body).toEqual({
        code: "STO_WA_APPROVAL_DB_FAILURE",
        message:
          "Could not prepare the WhatsApp approval request. No message was sent. Reference: " +
          "freeze_order_revision_snapshot/read_current_stock_transfer_lines (42804).",
      });
      expect(JSON.stringify(res.body)).not.toContain("secret");
      expect(wa.sendApproval).not.toHaveBeenCalled();
      expect(
        await w.q(`SELECT id FROM stock_transfer_order_approval_batches WHERE company_id = $1`, [w.companyId])
      ).toEqual([]);
    }));

  it("tells the operator not to resend when the send outcome is uncertain", () =>
    withFactoryWorld(async (w) => {
      const s = await seed(w);
      const transferId = await order(w, s);
      wa.sendApproval.mockResolvedValueOnce({ outcome: "uncertain", instanceId: "1101", error: "timeout" });
      const res = await w.agent
        .post(`${BASE}/requests`)
        .send({ destinationLocationId: s.destinationId, transferIds: [transferId] });
      expect(res.status).toBe(202);
      expect(res.body.message).toMatch(/do not send this batch again/i);
    }));
});

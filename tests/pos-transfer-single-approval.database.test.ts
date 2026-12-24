/** Choosing the cashier who approves stock transfers, checking WhatsApp delivery, and approving one revision. */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { connectWhatsApp, withFakeGreenApi } from "./helpers/fakeGreenApi";
import { revisionWorld, transferQuantities } from "./helpers/stockTransferRevisionWorld";

const SETTINGS = "/api/settings/pos-transfer-approval";
const CHAT = "120363000000000999@g.us";
const MISSING = 2_147_481_900;

async function cashier(w: FactoryWorld) {
  const agent = await w.agentFor("POS");
  const [user] = await w.q<{ id: string }>(
    `SELECT user_id AS id FROM user_company_roles WHERE company_id = $1 AND role = 'POS'`,
    [w.companyId]
  );
  return { agent, id: user.id };
}
const whatsAppGroup = (w: FactoryWorld, companyId = w.companyId) =>
  w.one(
    `INSERT INTO stock_transfer_export_wa_groups (company_id, name, chat_id) VALUES ($1, 'Drivers', $2) RETURNING id`,
    [companyId, CHAT]
  );
const saved = (w: FactoryWorld) =>
  w.q(`SELECT user_id, group_id FROM pos_transfer_approval_settings WHERE company_id = $1`, [w.companyId]);

describe("choosing the approver", () => {
  it("accepts only an active cashier and a group of this company, and can be cleared", () =>
    withFactoryWorld(async (w) => {
      const pos = await cashier(w);
      const groupId = await whatsAppGroup(w);
      const other = await w.one(`INSERT INTO companies (code, name) VALUES ($1::varchar, $1::text) RETURNING id`, [
        `${w.tag}O`,
      ]);
      const foreignGroup = await whatsAppGroup(w, other);
      const refused = async (body: object, message: string) => {
        const res = await w.agent.put(SETTINGS).send(body);
        expect([res.status, res.body.message]).toEqual([400, message]);
      };
      await refused({ userId: " ", groupId: null }, "Select one POS user, or None.");
      await refused({ userId: null, groupId: 0 }, "Select a configured WhatsApp group, or None.");
      await refused({ userId: w.userId, groupId: null }, "Selected user is not an active POS user in this company.");
      await refused({ userId: pos.id, groupId: foreignGroup }, "WhatsApp group must belong to the selected company.");
      expect(await saved(w)).toEqual([]);

      expect((await w.agent.put(SETTINGS).send({ userId: pos.id, groupId })).body).toEqual({ ok: true });
      expect(await saved(w)).toEqual([{ user_id: pos.id, group_id: groupId }]);
      for (const res of [
        await pos.agent.get(SETTINGS),
        await pos.agent.put(SETTINGS).send({ userId: null, groupId: null }),
        await pos.agent.get(`${SETTINGS}/delivery-health`),
      ])
        expect(res.status).toBe(403);
      expect((await w.agent.put(SETTINGS).send({ userId: null, groupId: null })).status).toBe(200);
      expect(await saved(w)).toEqual([{ user_id: null, group_id: null }]);
    }));

  it("tells the administrator whether WhatsApp can reach the group", () =>
    withFakeGreenApi((api) =>
      withFactoryWorld(async (w) => {
        const pos = await cashier(w);
        await w.q(`DELETE FROM whatsapp_settings`);
        await w.agent.put(SETTINGS).send({ userId: pos.id, groupId: await whatsAppGroup(w) });
        const health = async () => (await w.agent.get(`${SETTINGS}/delivery-health`)).body;
        expect(await health()).toMatchObject({ whatsappState: "notConfigured", groupVisible: null, ready: false });
        await connectWhatsApp(w);
        api.reply("getStateInstance", { body: { stateInstance: "authorized" } });
        api.reply("getChats", { body: [{ id: CHAT, name: "Drivers", type: "group" }] });
        expect(await health()).toMatchObject({ whatsappState: "authorized", groupVisible: true, ready: true });
        api.reply("getChats", { body: [] });
        expect(await health()).toMatchObject({ groupVisible: false, ready: false });
        api.reply("getChats", { status: 500, body: "down" });
        expect(await health()).toMatchObject({ groupVisible: null, ready: false });
      })
    ));
});

describe("approving one revision from the till", () => {
  async function pending(w: FactoryWorld) {
    const r = await revisionWorld(w);
    const pos = await cashier(w);
    const revisionId = await w.one(
      `INSERT INTO stock_transfer_revisions (transfer_id, revision_number, status) VALUES ($1, 1, 'pending') RETURNING id`,
      [r.transferId]
    );
    await w.q(
      `INSERT INTO stock_transfer_revision_items (revision_id, stock_item_id, stock_item_name, source_location_id,
         original_quantity, new_quantity, delta) VALUES ($1, $2, 'Bale A', $3, 4, 6, 2)`,
      [revisionId, r.itemA, w.locationId]
    );
    const approve = (id: number, agent = pos.agent) =>
      agent.post(`/api/pos-transfer-approval/${id}/approve-send`).send({});
    const queue = async () => (await pos.agent.get("/api/pos-transfer-approval/queue")).body;
    return { ...r, pos, approve, queue, revisionId };
  }

  it("is only for the chosen cashier, with WhatsApp connected, and moves the stock once", () =>
    withFakeGreenApi((api) =>
      withFactoryWorld(async (w) => {
        const r = await pending(w);
        await w.q(`DELETE FROM whatsapp_settings`);
        expect((await r.approve(r.revisionId, w.agent)).status).toBe(403);
        expect(await r.queue()).toEqual({ enabled: false, destinations: [] });
        expect((await r.approve(r.revisionId)).body.message).toContain("not enabled for transfer approval");
        await w.agent.put(SETTINGS).send({ userId: r.pos.id, groupId: null });
        expect(await r.queue()).toEqual({ enabled: false, needsGroup: true, destinations: [] });
        await w.agent.put(SETTINGS).send({ userId: r.pos.id, groupId: await whatsAppGroup(w) });
        const queue = await r.queue();
        expect(queue.enabled).toBe(true);
        expect(queue.destinations).toEqual([
          expect.objectContaining({
            destinationId: r.shop,
            transfers: [expect.objectContaining({ transferId: r.transferId })],
          }),
        ]);
        const offline = await r.approve(r.revisionId);
        expect([offline.status, offline.body.message]).toEqual([409, expect.stringContaining("disconnected")]);
        await connectWhatsApp(w);
        expect((await r.approve(MISSING)).status).toBeGreaterThanOrEqual(400);
        expect(await transferQuantities(w, r.transferId)).toEqual([4, 2]);

        const done = await r.approve(r.revisionId);
        expect(done.body).toMatchObject({ approved: true, sent: true });
        expect(await transferQuantities(w, r.transferId)).toEqual([6, 2]);
        expect(api.calls[0].body).toContain('filename="Truck_Trip_Shop_');
        expect(api.calls[0].body).toContain(CHAT);
        const audit = await w.q(
          `SELECT changes FROM audit_log WHERE table_name = 'stock_transfer_revisions' AND record_id = $1 AND user_id = $2`,
          [String(r.revisionId), r.pos.id]
        );
        expect(audit).toEqual([{ changes: expect.objectContaining({ status: { old: "pending", new: "approved" } }) }]);
        const twice = await r.approve(r.revisionId);
        expect([twice.status, twice.body.message]).toEqual([409, expect.stringContaining("will not be sent twice")]);
        expect(api.calls).toHaveLength(1);
      })
    ));

  it("keeps the approval when the message cannot be delivered", () =>
    withFakeGreenApi((api) =>
      withFactoryWorld(async (w) => {
        const r = await pending(w);
        await w.agent.put(SETTINGS).send({ userId: r.pos.id, groupId: await whatsAppGroup(w) });
        await connectWhatsApp(w);
        api.reply("sendFileByUpload", { status: 400, body: "no" });
        const res = await r.approve(r.revisionId);
        expect(res.body).toMatchObject({ approved: true, sent: false });
        expect(res.body.message).toContain("Ask an administrator to resend");
        expect(await transferQuantities(w, r.transferId)).toEqual([6, 2]);
      })
    ));
});

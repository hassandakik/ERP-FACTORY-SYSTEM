/** Reports sent to WhatsApp on demand: till stock, stock and net position, weekly production. */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { ACCEPTED, connectWhatsApp, withFakeGreenApi } from "./helpers/fakeGreenApi";

const CHAT = "120363000000000999@g.us";
const NO = { status: 400, body: "blocked" };

async function stock(w: FactoryWorld, name: string, quantity: string, uom: string, groupName?: string) {
  const code = `${w.tag}${name.slice(0, 3)}`;
  const groupId = groupName
    ? await w.one(`INSERT INTO stock_groups (company_id, code, name) VALUES ($1, $2, $3) RETURNING id`, [
        w.companyId,
        code,
        groupName,
      ])
    : null;
  const item = await w.one(
    `INSERT INTO stock_items (company_id, code, name, uom, stock_group_id) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [w.companyId, code, name, uom, groupId]
  );
  await w.q(
    `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value) VALUES ($1, $2, $3, $4, 1, $4)`,
    [w.companyId, w.locationId, item, quantity]
  );
}

describe("the till's stock message", () => {
  const send = (w: FactoryWorld, body: object = {}) => w.agent.post("/api/pos/send-shift-report").send(body);

  it("lists the location's stock by group with today's sales", () =>
    withFakeGreenApi((api) =>
      withFactoryWorld(async (w) => {
        await connectWhatsApp(w, 2);
        expect((await send(w)).body.message).toBe("No location found for this user");
        expect((await send(w, { locationId: 2_147_481_900 })).status).toBe(404);
        expect((await send(w, { locationId: w.locationId })).body.message).toContain("group not configured");
        await w.q(`UPDATE locations SET whatsapp_group_chat_id = $2 WHERE id = $1`, [w.locationId, CHAT]);
        expect((await send(w, { locationId: w.locationId })).status).toBe(200);
        expect(JSON.parse(api.calls[0].body).message).toContain("No stock data available");

        await stock(w, "Shirts", "1200", "PCS", "Clothes");
        await stock(w, "Shoes", "-3", "PAIR", "Footwear");
        await stock(w, "Rags", "5", "");
        await w.q(
          `INSERT INTO pos_shifts (company_id, location_id, user_id, username, opened_at, sales_count, sales_total)
           VALUES ($1, $2, $3, 'till', now(), 7, 1250.5)`,
          [w.companyId, w.locationId, w.userId]
        );
        await w.q(`UPDATE user_company_roles SET assigned_location_id = $2 WHERE user_id = $1`, [
          w.userId,
          w.locationId,
        ]);
        expect((await send(w)).body.message).toBe("Stock report sent to WhatsApp");
        const { chatId, message } = JSON.parse(api.calls[1].body);
        expect(chatId).toBe(CHAT);
        for (const part of ["*Clothes*", "• Shirts: 1,200 PCS", "• Shoes: -3 PAIR ⚠️", "*General*", "• Rags: 5"])
          expect(message).toContain(part);
        expect(message).toContain("*Sales Today:* 7 transactions | 1,250.50");

        api.reply("sendMessage", NO);
        const failed = await send(w);
        expect(failed.status).toBe(502);
        expect(failed.body.message).toContain("blocked");
      })
    ));
});

describe("stock and net position files", () => {
  it("goes to an active recipient of a company the user can open, and reports each failed file", () =>
    withFakeGreenApi((api) =>
      withFactoryWorld(async (w) => {
        await connectWhatsApp(w);
        const recipientId = await w.one(
          `INSERT INTO whatsapp_recipients (company_id, name, chat_id, active) VALUES ($1, 'Owner', $2, true) RETURNING id`,
          [w.companyId, CHAT]
        );
        const other = await w.one(`INSERT INTO companies (code, name) VALUES ($1::varchar, $1::text) RETURNING id`, [
          `${w.tag}O`,
        ]);
        await stock(w, "Shirts", "12", "PCS", "Clothes");
        const send = (body: object) => w.agent.post("/api/whatsapp/send-stock-report").send(body);
        const answer = async (body: object) => {
          const res = await send(body);
          return [res.status, res.body.message];
        };
        const ok = { companyId: w.companyId, recipientId };
        expect((await send({ ...ok, companyId: "120e-1" })).status).toBeGreaterThanOrEqual(400);
        expect(await answer({ recipientId })).toEqual([400, "companyId is required"]);
        expect((await send({ ...ok, companyId: other })).status).toBe(403);
        expect(await answer({ companyId: w.companyId })).toEqual([400, "recipientId is required"]);
        expect(await answer({ ...ok, recipientId: 2_147_481_900 })).toEqual([404, "Recipient not found or inactive"]);
        expect(api.calls).toEqual([]);

        api.reply("sendFileByUpload", NO);
        expect(await answer(ok)).toEqual([502, "Green API 400: blocked"]);
        api.reply("sendFileByUpload", ACCEPTED, NO);
        expect((await send(ok)).status).toBe(502);
        api.reply("sendFileByUpload", ACCEPTED);
        expect(await answer(ok)).toEqual([200, `Stock PDF + Net Position Excel sent to ${CHAT}`]);
        expect(api.calls.at(-2)?.body).toMatch(/filename="Stock_.*\.pdf"/);
        expect(api.calls.at(-1)?.body).toMatch(/filename="NetPosition_.*\.xlsx"/);
      })
    ));
});

describe("the weekly production report", () => {
  it("needs a group and credentials, then sends the workbook", () =>
    withFakeGreenApi((api) =>
      withFactoryWorld(async (w) => {
        const url = "/api/factory/weekly-report-wa-settings";
        const send = () => w.agent.post("/api/factory/send-weekly-report-whatsapp").send({});
        await w.q(`DELETE FROM whatsapp_settings`);
        expect((await w.agent.get(url)).body).toEqual({ groupChatId: "", hasCredentials: false });
        expect((await send()).body.message).toContain("No WhatsApp group configured");
        expect((await w.agent.patch(url).send({ groupChatId: CHAT })).status).toBe(200);
        expect((await send()).body.message).toBe("WhatsApp credentials not configured.");
        await connectWhatsApp(w);
        expect((await w.agent.get(url)).body).toEqual({ groupChatId: CHAT, hasCredentials: true });
        expect((await send()).body).toEqual({ success: true });
        expect(api.calls[0].body).toContain(CHAT);
        api.reply("sendFileByUpload", NO);
        const failed = await send();
        expect([failed.status, failed.body.message]).toEqual([500, "Green API 400: blocked"]);
      })
    ));
});

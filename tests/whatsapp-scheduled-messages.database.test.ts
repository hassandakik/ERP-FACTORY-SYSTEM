/** WhatsApp: recurring messages, account rules and the documents sent after a POS import, against a local provider. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runScheduledWhatsAppMessages } from "../server/services/scheduledWhatsAppMessages";
import { startGreenApiFake, type GreenApiFake } from "./helpers/greenApiFake";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

let provider: GreenApiFake;
beforeEach(async () => {
  provider = await startGreenApiFake();
});
afterEach(() => provider.close());

const connect = (w: FactoryWorld, enabled = true) =>
  w.q(
    `INSERT INTO whatsapp_settings(id,enabled,instance_id,api_token) VALUES(1,$1,'1101000001','token')
     ON CONFLICT(id) DO UPDATE SET enabled=excluded.enabled, instance_id=excluded.instance_id, api_token=excluded.api_token`,
    [enabled]
  );

describe("recurring WhatsApp messages", () => {
  // Monday 4 May 2026, 10:30 in Beirut.
  const monday = new Date("2026-05-04T07:30:00Z");

  it("sends each due message once per group and day, and keeps every failure", async () => {
    await withFactoryWorld(async (w) => {
      const { companyId, one, q } = w;
      const insert = rowInserter(one);
      const group = (name: string, active = true, isGroup = true) =>
        insert("whatsapp_recipients", {
          company_id: companyId,
          name,
          chat_id: `${name}@g.us`,
          active,
          is_group: isGroup,
        });
      const [ali, rana, away, single] = [
        await group("ali"),
        await group("rana"),
        await group("away", false),
        await group("single", true, false),
      ];
      const plan = async (title: string, over: Record<string, unknown>, people: number[]) => {
        const id = await insert("whatsapp_message_schedules", {
          company_id: companyId,
          title,
          message: `Message ${title}`,
          enabled: true,
          weekly_times: JSON.stringify({ "1": "10:00" }),
          created_at: "2026-04-01",
          updated_at: "2026-04-01",
          ...over,
        });
        for (const recipient of people)
          await q("INSERT INTO whatsapp_message_schedule_recipients(schedule_id,recipient_id) VALUES($1,$2)", [
            id,
            recipient,
          ]);
        return id;
      };
      const due = await plan("due", {}, [ali, rana, away, single]);
      await plan("later", { weekly_times: JSON.stringify({ "1": "10:31" }) }, [ali]);
      await plan("ended", { end_date: "2026-05-03" }, [ali]);
      await plan("changed", { updated_at: "2026-05-04T07:15:00Z" }, [ali]);
      await plan("nowhere", { timezone: "Mars/Olympus" }, [ali]);
      await q(
        `INSERT INTO whatsapp_message_schedule_deliveries(schedule_id,recipient_id,recipient_name,local_date,message_snapshot,created_at)
         VALUES($1,$2,'ali','2026-04-27','Message due',now()-interval '1 hour')`,
        [due, ali]
      );
      const deliveries = () =>
        q(
          `SELECT recipient_name AS name, local_date::text AS day, status, error, sent_at IS NOT NULL AS sent
             FROM whatsapp_message_schedule_deliveries WHERE schedule_id=$1 ORDER BY local_date, name`,
          [due]
        );
      const interrupted = {
        name: "ali",
        day: "2026-04-27",
        status: "failed",
        error: "Delivery outcome uncertain after scheduler interruption; not retried automatically",
        sent: false,
      };
      await connect(w, false);
      await runScheduledWhatsAppMessages(monday);
      expect(await deliveries()).toEqual([interrupted]);

      await connect(w);
      provider.reply("sendMessage", (body) =>
        body.includes("rana")
          ? { status: 466, body: { message: "quota used up" } }
          : { status: 200, body: { idMessage: "M1" } }
      );
      await runScheduledWhatsAppMessages(monday);
      const sent = [
        interrupted,
        { name: "ali", day: "2026-05-04", status: "sent", error: null, sent: true },
        { name: "rana", day: "2026-05-04", status: "failed", error: expect.any(String), sent: false },
      ];
      expect(await deliveries()).toEqual(sent);
      const calls = provider.calls.length;
      await runScheduledWhatsAppMessages(new Date(monday.getTime() + 30_000));
      expect(await deliveries()).toEqual(sent);
      expect(provider.calls).toHaveLength(calls);
      const texts = provider.calls.map((call) => JSON.parse(call.body)).filter((body) => body.chatId === "ali@g.us");
      expect(texts).toMatchObject([{ message: "Message due" }]);
    });
  });
});

describe("WhatsApp rules of accounts", () => {
  it("keeps one rule per account of the selected company, whatever kind of account it is", async () => {
    await withFactoryWorld(
      async ({ companyId, one, tag, agent }) => {
        const insert = rowInserter(one);
        const base = { company_id: companyId, code: tag };
        const accounts = {
          ledger: await insert("ledger_accounts", { ...base, name: "Rent", account_type: "Expense" }),
          bank: await insert("bank_accounts", { ...base, name: "Main", bank_name: "Bank", account_number: "1" }),
          customer: await insert("customers", { ...base, legal_name: "Buyer" }),
          supplier: await insert("suppliers", { ...base, legal_name: "Seller", email: `${tag}@example.test` }),
          employee: await insert("employees", {
            ...base,
            first_name: "Sam",
            last_name: "Lee",
            join_date: "2026-01-01",
          }),
          "fixed-asset": await insert("fixed_assets", {
            ...base,
            name: "Truck",
            category: "Vehicles",
            purchase_amount: 1,
            purchase_date: "2026-01-01",
          }),
        };
        const other = await insert("companies", { code: `${tag}X`, name: `${tag} other` });
        const foreign = await insert("customers", { company_id: other, code: tag, legal_name: "Not ours" });
        for (const [accountType, id] of Object.entries(accounts)) {
          const url = `/api/accounts/${id}/whatsapp-rule`;
          const none = await agent.get(url).query({ accountType });
          expect(none.status, `${accountType} ${none.text}`).toBe(200);
          expect(none.body).toMatchObject({ id: null, enabled: false, sendOnPayment: true });
          const saved = await agent
            .put(url)
            .send({ accountType, enabled: true, whatsappChatId: "1@g.us", sendOnJournal: false });
          expect(saved.status, saved.text).toBe(200);
          const changed = await agent.put(url).send({ accountType, enabled: true, whatsappChatId: "2@g.us" });
          expect(changed.body).toMatchObject({ id: saved.body.id, whatsappChatId: "2@g.us", sendOnJournal: true });
          expect((await agent.get(url).query({ accountType })).body).toMatchObject({
            id: saved.body.id,
            enabled: true,
          });
        }
        const refused = await agent.put(`/api/accounts/${foreign}/whatsapp-rule`).send({ accountType: "customer" });
        expect(refused).toMatchObject({ status: 404, body: { message: "Account not found" } });
        const unknown = await agent.get(`/api/accounts/${foreign}/whatsapp-rule`).query({ accountType: "planet" });
        expect(unknown).toMatchObject({ status: 400, body: { message: "Unsupported account type" } });
      },
      { companyType: "erp" }
    );
  });
});

describe("documents sent after a POS import", () => {
  it("sends the invoice and the stock report to the shop's group", async () => {
    await withFactoryWorld(
      async (w) => {
        const { companyId, locationId, one, q, tag, agent } = w;
        const insert = rowInserter(one);
        await connect(w);
        await q("UPDATE locations SET name='Shop 1', whatsapp_group_chat_id='shop@g.us' WHERE id=$1", [locationId]);
        const cash = await insert("ledger_accounts", {
          company_id: companyId,
          code: `${tag}C`,
          name: "Till",
          account_type: "Cash",
        });
        const item = await insert("stock_items", { company_id: companyId, code: tag, name: "Shirts", uom: "PCS" });
        await insert("inventory", {
          company_id: companyId,
          location_id: locationId,
          stock_item_id: item,
          quantity: 10,
          average_rate: 4,
          total_value: 40,
        });
        const files = () => provider.calls.filter((call) => call.method.startsWith("sendFileByUpload"));
        const sell = async (quantity: number) => {
          const res = await agent.post("/api/pos-import/import").send({
            locationId,
            saleDate: "2026-05-04",
            cashAccountId: cash,
            currency: "USD",
            items: [{ barcode: tag, quantity, rate: "9.00" }],
          });
          expect(res.status, res.text).toBeLessThan(300);
        };
        provider.reply("sendFileByUpload", () => ({ status: 200, body: { idMessage: "F1" } }));
        await sell(3);
        await vi.waitFor(() => expect(files()).toHaveLength(2), { timeout: 20_000, interval: 50 });
        const [invoice, stock] = files().map((call) => call.body);
        expect(invoice).toContain("shop@g.us");
        expect(invoice).toContain('filename="Shop 1 Invoice 2026-05-04.pdf"');
        expect(invoice).toContain("%PDF");
        expect(stock).toContain("Stock Report");

        provider.reply("sendFileByUpload", () => ({ status: 500, body: { message: "down" } }));
        await sell(2);
        await vi.waitFor(() => expect(files().at(-1)?.body).toContain("Stock Report"), {
          timeout: 20_000,
          interval: 50,
        });
        const [left] = await q("SELECT quantity::float8 AS quantity FROM inventory WHERE stock_item_id=$1", [item]);
        expect(left).toEqual({ quantity: 5 });
      },
      { companyType: "erp" }
    );
  });
});

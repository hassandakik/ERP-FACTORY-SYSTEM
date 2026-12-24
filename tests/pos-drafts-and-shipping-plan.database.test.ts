/** Saved till drafts, the shipping schedule and the message prepared for a container's customer. */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { loadingWithBales } from "./helpers/dispatchFlowFixture";

const MISSING = 2_147_481_900;

describe("till drafts", () => {
  async function till(w: FactoryWorld) {
    const itemId = await w.one(
      `INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, $2, 'Shirts', 'PCS') RETURNING id`,
      [w.companyId, `${w.tag}I`]
    );
    const items = [{ stockItemId: itemId, quantity: "2", rate: "5", amount: "10" }];
    return { itemId, items, url: "/api/pos/drafts" };
  }

  it("are saved with their currency, changed and deleted by the cashier who made them", () =>
    withFactoryWorld(async (w) => {
      const { items, itemId, url } = await till(w);
      const post = (body: object) => w.agent.post(url).send(body);
      expect((await post({ items })).body.message).toBe("Location is required");
      expect((await post({ locationId: w.locationId, items: [] })).body.message).toBe("At least one item is required");
      const noRate = await post({ locationId: w.locationId, items, currencyCode: "CDF" });
      expect(noRate.body.message).toBe("Invalid draft currency or exchange rate.");
      const made = await post({
        locationId: w.locationId,
        items,
        currencyCode: "CDF",
        exchangeRate: "2800",
        notes: "hold",
        isCreditSale: true,
      });
      expect(made.status, made.text).toBe(201);
      const one = `${url}/${made.body.id}`;
      const row = async () =>
        (
          await w.q(
            `SELECT currency_code, exchange_rate::int AS rate, notes, is_credit_sale, payment_account_type FROM draft_pos_sales WHERE id = $1`,
            [made.body.id]
          )
        )[0];
      expect(await row()).toEqual({
        currency_code: "CDF",
        rate: 2800,
        notes: "hold",
        is_credit_sale: true,
        payment_account_type: null,
      });

      const patch = (body: object, agent = w.agent) => agent.patch(one).send(body);
      expect((await patch({ currencyCode: "USD" })).body.message).toBe("Currency changes require draft items.");
      expect((await patch({ currencyCode: "EUR", items })).status).toBe(400);
      const kept = await patch({
        notes: "ready",
        isCreditSale: false,
        paymentAccountType: "cash",
        paymentAccountId: 7,
        locationId: w.locationId,
      });
      expect(kept.status, kept.text).toBe(200);
      expect(await row()).toMatchObject({
        currency_code: "CDF",
        rate: 2800,
        notes: "ready",
        payment_account_type: "cash",
      });
      // Items sent without a currency may be in another one: the old label must not stay on them.
      const replaced = [{ stockItemId: itemId, quantity: "3", rate: "6", amount: "18" }];
      expect((await patch({ items: replaced })).status).toBe(200);
      expect(await row()).toMatchObject({ currency_code: null, rate: null });
      const lines = await w.q(
        `SELECT quantity::int AS q, rate::int AS r FROM draft_pos_sale_items WHERE draft_id = $1`,
        [made.body.id]
      );
      expect(lines).toEqual([{ q: 3, r: 6 }]);

      const other = await w.agentFor("Admin");
      for (const res of [await other.get(one), await patch({ notes: "x" }, other), await other.delete(one).send({})])
        expect([res.status, res.body.message]).toEqual([403, "Access denied"]);
      expect((await w.agent.patch(`${url}/${MISSING}`).send({ notes: "x" })).status).toBe(404);
      expect((await w.agent.delete(one).send({})).status).toBe(204);
      expect((await w.agent.delete(one).send({})).status).toBe(404);
      expect((await w.agent.get(url)).body).toEqual([]);
    }));

  it("show a cashier the last prices of their own locations only", () =>
    withFactoryWorld(async (w) => {
      const { itemId } = await till(w);
      await w.q(
        `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value) VALUES ($1, $2, $3, 1, 1, 1)`,
        [w.companyId, w.locationId, itemId]
      );
      for (const [date, price] of [
        ["2026-05-01", 9],
        ["2026-05-02", 11],
      ]) {
        const voucherId = await w.one(
          `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount) VALUES ($1, $2, 'Sales', $3, 1) RETURNING id`,
          [w.companyId, `${w.tag}${price}`, date]
        );
        await w.q(
          `INSERT INTO sales_items (voucher_id, stock_item_id, quantity, selling_price, cost_price, total_sales, total_cost, profit)
           VALUES ($1, $2, 1, $3, 1, $3, 1, 1)`,
          [voucherId, itemId, price]
        );
      }
      const pos = await w.agentFor("POS");
      const get = (locationId: number) => pos.get("/api/pos/last-sold-prices").query({ locationId });
      expect((await get(0)).status).toBe(400);
      expect((await get(MISSING)).status).toBe(403);
      expect((await get(w.locationId)).body.message).toContain("not allowed to use this POS location");
      await w.q(
        `INSERT INTO user_locations (user_id, company_id, location_id)
         SELECT user_id, company_id, $2 FROM user_company_roles WHERE company_id = $1 AND role = 'POS'`,
        [w.companyId, w.locationId]
      );
      const prices = (await get(w.locationId)).body;
      expect(Number(prices[itemId])).toBe(11);
    }));
});

describe("the shipping schedule", () => {
  it("checks each field and archives and restores a row", () =>
    withFactoryWorld(async (w) => {
      const url = "/api/factory/scheduled-containers";
      const made = await w.agent.post(url).send({ date: "2026-07-01", shippingCompany: "MSC", scheduledContainers: 3 });
      expect(made.status, made.text).toBe(200);
      const one = `${url}/${made.body.id}`;
      const patch = (body: object) => w.agent.patch(one).send(body);
      for (const [field, value] of [
        ["date", ""],
        ["date", "2026-13-45"],
        ["shippingCompany", " "],
        ["scheduledContainers", "many"],
        ["scheduledContainers", -1],
      ]) {
        const res = await patch({ [String(field)]: value });
        expect([res.status, res.body.field]).toEqual([400, field]);
      }
      expect((await patch({})).body.message).toBe("No fields to update");
      const all = {
        date: "2026-07-02",
        shippingCompany: " CMA ",
        scheduledContainers: "4",
        note: "",
        details: "Reefers",
      };
      expect((await patch({ ...all, isArchived: true })).body).toMatchObject({
        date: "2026-07-02",
        shippingCompany: "CMA",
        scheduledContainers: 4,
        note: null,
        details: "Reefers",
        isArchived: true,
      });
      expect((await patch({ isArchived: false })).body).toMatchObject({ isArchived: false, archivedAt: null });
      expect((await w.agent.patch(`${url}/${MISSING}`).send({ note: "x" })).status).toBe(404);
      expect((await w.agent.delete(one).send({})).body).toEqual({ ok: true });
      expect((await w.agent.get(url)).body).toEqual([]);
    }));

  it("prepares the customer's message with the files that can really be sent", () =>
    withFactoryWorld(async (w) => {
      const { orderId, customerId } = await loadingWithBales(w, ["10.00"]);
      const rowId = await w.one(
        `INSERT INTO factory_shipping_container_rows (company_id, customer_order_id, order_date) VALUES ($1, $2, '2026-06-01') RETURNING id`,
        [w.companyId, orderId]
      );
      const preview = async (id: number | string = rowId) =>
        w.agent.get(`/api/factory/shipping-container-rows/${id}/whatsapp-preview`);
      expect((await preview("x")).status).toBe(400);
      expect((await preview(MISSING)).status).toBe(404);
      const bare = (await preview()).body;
      expect(bare.whatsappContact).toBeNull();
      expect(bare.defaultMessage).toContain("Container: —");
      await w.q(`UPDATE customers SET phone = '+24381' WHERE id = $1`, [customerId]);
      await w.q(
        `UPDATE customer_orders SET container_number = 'MSCU1', destination = 'Dubai', shipping_company = 'MSC', invoice_number = 'INV-7' WHERE id = $1`,
        [orderId]
      );
      const doc = (name: string, data: string | null, type: string | null) =>
        w.one(
          `INSERT INTO factory_shipping_container_documents (company_id, scr_id, display_name, original_name, file_name, file_url, file_data, file_type)
           VALUES ($1, $2, $3, 'scan.pdf', 'f', '', $4, $5) RETURNING id`,
          [w.companyId, rowId, name, data, type]
        );
      const kept = await doc("Bill of lading", "JVBERi0=", "application/pdf");
      const lost = await doc("", null, null);
      const { files, defaultMessage, whatsappContact } = (await preview()).body;
      expect(whatsappContact).toBe("+24381");
      const byId = new Map(files.map((file: { id: string }) => [file.id, file]));
      expect(byId.get(`doc_${kept}`)).toMatchObject({ name: "Bill of lading", fileType: "PDF", available: true });
      expect(byId.get(`doc_${lost}`)).toMatchObject({ name: "scan.pdf", available: false });
      expect(byId.get(`doc_${lost}`)).toHaveProperty("unavailableReason", expect.stringContaining("re-upload"));
      for (const text of ["Truck Customer", "INV-7", "MSCU1", "Dubai", "MSC", "- Bill of lading"])
        expect(defaultMessage).toContain(text);
      expect(defaultMessage).not.toContain("scan.pdf");
    }));
});

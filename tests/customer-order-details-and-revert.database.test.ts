/** Container details, proforma link, order date and reverting an invoice, through the real routes. */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { loadingWithBales } from "./helpers/dispatchFlowFixture";

const order = (id: number, action = "") => `/api/factory/customer-orders/${id}${action}`;
const MISSING = 2_147_481_900;
const row = async (w: FactoryWorld, id: number) =>
  (await w.q<Record<string, unknown>>(`SELECT * FROM customer_orders WHERE id = $1`, [id]))[0];
const set = (w: FactoryWorld, id: number, values: string) =>
  w.q(`UPDATE customer_orders SET ${values} WHERE id = $1`, [id]);
const proforma = (w: FactoryWorld, customerId: number, active = true) =>
  w.one(
    `INSERT INTO customer_proformas (company_id, customer_id, name, is_active) VALUES ($1, $2, 'June', $3) RETURNING id`,
    [w.companyId, customerId, active]
  );

describe("container details", () => {
  it("saves trimmed details, clears with blanks and audits only what changed", () =>
    withFactoryWorld(async (w) => {
      const { orderId } = await loadingWithBales(w, ["10.00"]);
      const assign = (body: object, id = orderId) => w.agent.post(order(id, "/assign-container")).send(body);
      expect((await assign({})).body.message).toBe("No fields to update");
      expect((await assign({ containerNumber: "X" }, MISSING)).status).toBe(404);
      expect((await assign({ containerNumber: "X".repeat(101) })).body.message).toBe(
        "Container must be text up to 100 characters"
      );
      expect((await assign({ bookingInfo: "b".repeat(2001) })).body.message).toContain("up to 2000 characters");
      expect((await assign({ agentName: "Nobody" })).body.message).toBe("Select an agent from the saved list");
      const agents = "/api/factory/loading-agents";
      expect((await w.agent.post(agents).send({ name: "  " })).status).toBe(400);
      expect((await w.agent.post(agents).send({ name: " Blue Line " })).body).toEqual({ name: "Blue Line" });
      expect((await w.agent.post(agents).send({ name: "blue line" })).body).toEqual({ name: "Blue Line" });
      expect((await w.agent.get(agents)).body).toEqual(["Blue Line"]);

      const details = {
        containerNumber: " MSCU1 ",
        shippingCompany: "MSC",
        containerNotes: "Top row",
        bookingInfo: "BK-7",
        agentName: "Blue Line",
        destination: "Dubai",
      };
      const saved = await assign(details);
      expect(saved.body).toMatchObject({ ...details, containerNumber: "MSCU1" });
      const audits = () =>
        w.q<{ changes: object }>(
          `SELECT changes FROM audit_log WHERE table_name = 'factory_customer_orders' AND record_id = $1 ORDER BY id`,
          [String(orderId)]
        );
      const before = (await audits()).length;
      expect((await assign(details)).status).toBe(200);
      expect(await audits()).toHaveLength(before);
      expect((await assign({ shippingCompany: null, containerNotes: "  " })).body).toMatchObject({
        shippingCompany: null,
        containerNotes: null,
        containerNumber: "MSCU1",
      });
      expect(await audits()).toHaveLength(before + 1);
    }));

  it("keeps booking details from staff, who can still save the rest of the form", () =>
    withFactoryWorld(async (w) => {
      const { orderId } = await loadingWithBales(w, ["10.00"]);
      await set(w, orderId, "booking_info = 'BK-7', agent_name = 'Blue Line'");
      const staff = await w.agentFor("Factory Manager");
      const assign = (body: object) => staff.post(order(orderId, "/assign-container")).send(body);
      expect((await assign({ bookingInfo: "mine" })).status).toBe(403);
      expect((await assign({ agentName: "mine" })).status).toBe(403);
      expect((await staff.get("/api/factory/loading-agents")).status).toBe(403);
      expect((await staff.post("/api/factory/loading-agents").send({ name: "A" })).status).toBe(403);
      const saved = await assign({ bookingInfo: "", containerNumber: "MSCU2" });
      expect(saved.status).toBe(200);
      expect(saved.body).toMatchObject({ containerNumber: "MSCU2", bookingInfo: null, agentName: null });
      expect(await row(w, orderId)).toMatchObject({ booking_info: "BK-7", agent_name: "Blue Line" });
    }));

  it("keeps them out of the answers of every other order action", () =>
    withFactoryWorld(async (w) => {
      const { orderId } = await loadingWithBales(w, ["10.00", "10.00"]);
      await set(w, orderId, "booking_info = 'BK-7', agent_name = 'Blue Line', loading_started_at = now()");
      const staff = await w.agentFor("Factory Manager");
      const actions = [
        () => staff.post(order(orderId, "/cancel")).send({}),
        () => staff.post(order(orderId, "/restore-loading")).send({}),
        () => staff.post(order(orderId, "/charges")).send({ name: "Labels", amount: "3" }),
      ];
      for (const act of actions) {
        const res = await act();
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ id: orderId, bookingInfo: null, agentName: null });
      }
      const noted = await staff.patch(order(orderId, "/loading-note")).send({ note: "Gate 2" });
      expect(noted.body.order).toMatchObject({ id: orderId, bookingInfo: null, agentName: null });
      const admin = await w.agent.post(order(orderId, "/cancel")).send({});
      expect(admin.body).toMatchObject({ bookingInfo: "BK-7", agentName: "Blue Line" });
    }));

  it("changes the date of a draft only", () =>
    withFactoryWorld(async (w) => {
      const { orderId } = await loadingWithBales(w, ["10.00"]);
      const date = (body: object, id = orderId) => w.agent.patch(order(id, "/date")).send(body);
      expect((await date({})).body.message).toBe("orderDate is required");
      expect((await date({ orderDate: "2026-06-09" }, MISSING)).status).toBe(404);
      expect((await date({ orderDate: "2026-06-09" })).body.message).toContain("Only DRAFT");
      await set(w, orderId, "status = 'DRAFT'");
      expect((await date({ orderDate: "2026-06-09" })).body.orderDate).toBe("2026-06-09");
      expect((await date({ orderDate: "not a date" })).status).toBe(400);
    }));
});

describe("linking a proforma to a loading", () => {
  const linkTo = (w: FactoryWorld, id: number, proformaId: number | null) =>
    w.agent.patch(order(id, "/link-proforma")).send({ proformaId });

  it("links as a reference, keeps a customized plan when saved again, and clears it on unlink", () =>
    withFactoryWorld(async (w) => {
      const { orderId, customerId } = await loadingWithBales(w, ["10.00"]);
      const id = await proforma(w, customerId);
      const plan = () => w.q(`SELECT id FROM customer_order_expected_lines WHERE order_id = $1`, [orderId]);
      expect((await linkTo(w, orderId, id)).body).toMatchObject({ success: true, linked: { proformaId: id } });
      expect((await linkTo(w, orderId, id)).body).toMatchObject({ linked: { unchanged: true } });
      expect((await linkTo(w, orderId, null)).body).toMatchObject({ linked: { proformaId: null } });
      expect((await row(w, orderId)).proforma_id_used).toBeNull();
      expect(await plan()).toEqual([]);
    }));

  it("refuses another customer's, an inactive or a missing proforma, and orders that are not loading", () =>
    withFactoryWorld(async (w) => {
      const { orderId, customerId } = await loadingWithBales(w, ["10.00"]);
      const other = await loadingWithBales(w, ["10.00"]);
      expect((await linkTo(w, orderId, MISSING)).status).toBe(404);
      expect((await linkTo(w, MISSING, await proforma(w, customerId))).status).toBe(404);
      expect((await linkTo(w, orderId, await proforma(w, customerId, false))).body.message).toContain("not active");
      expect((await linkTo(w, orderId, await proforma(w, other.customerId))).body.message).toContain(
        "Customer mismatch"
      );
      await set(w, orderId, "status = 'VERIFIED'");
      expect((await linkTo(w, orderId, null)).body.message).toContain("LOADING order");
      expect((await row(w, orderId)).proforma_id_used).toBeNull();
    }));
});

describe("reverting an invoice", () => {
  const revert = (w: FactoryWorld, id: number) => w.agent.post(order(id, "/unfinalize")).send({ txDate: "2026-06-05" });
  const balance = (w: FactoryWorld, customerId: number, orderId: number, type: string) =>
    w.one(
      `INSERT INTO customer_balances (company_id, customer_id, transaction_type, reference_type, reference_id, debit_amount, balance, transaction_date)
       VALUES ($1, $2, $3, 'INVOICE', $4, 10, 10, '2026-06-01') RETURNING id`,
      [w.companyId, customerId, type, orderId]
    );

  it("takes the sale off the customer, reserves the bales again and leaves one daybook line", () =>
    withFactoryWorld(async (w) => {
      const { orderId, customerId, bales } = await loadingWithBales(w, ["10.00"]);
      expect((await revert(w, orderId)).body.message).toBe("Only FINALIZED orders can be reverted");
      expect((await revert(w, MISSING)).body.message).toBe("Order not found");
      await set(w, orderId, "status = 'FINALIZED', invoice_number = 'INV-77', loading_started_at = now()");
      await w.q(`UPDATE factory_bales SET status = 'SOLD' WHERE id = $1`, [bales[0].baleId]);
      await balance(w, customerId, orderId, "SALE");
      const legacy = await w.one(
        `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, source_module)
         VALUES ($1, 'CHARGE-INV-77-1', 'Journal', '2026-06-01', 0, 'FACTORY') RETURNING id`,
        [w.companyId]
      );
      const res = await revert(w, orderId);
      expect(res.body).toEqual({ message: "Invoice reverted successfully", restoredTo: "LOADING" });
      expect(await row(w, orderId)).toMatchObject({ status: "LOADING", invoice_number: "INV-77" });
      expect(await w.q(`SELECT id FROM customer_balances WHERE reference_id = $1`, [orderId])).toEqual([]);
      expect(await w.q(`SELECT status FROM factory_bales WHERE id = $1`, [bales[0].baleId])).toEqual([
        { status: "RESERVED_FOR_ORDER" },
      ]);
      const live = await w.q(`SELECT id FROM vouchers WHERE id = $1 AND deleted_at IS NULL`, [legacy]);
      expect(live).toEqual([]);
      const daybook = await w.q(
        `SELECT tx_type, description FROM factory_daybook_entries WHERE company_id = $1 AND reference_id = $2`,
        [w.companyId, orderId]
      );
      expect(daybook).toEqual([
        { tx_type: "INVOICE_REVERTED", description: "Invoice INV-77 reverted to LOADING – Truck Customer" },
      ]);
    }));

  it("is refused while a payment is recorded, and returns a direct invoice to draft", () =>
    withFactoryWorld(async (w) => {
      const { orderId, customerId } = await loadingWithBales(w, ["10.00"]);
      await set(w, orderId, "status = 'FINALIZED', invoice_number = 'INV-78'");
      const payment = await balance(w, customerId, orderId, "PAYMENT");
      expect((await revert(w, orderId)).body.message).toContain("payments recorded against it");
      expect((await row(w, orderId)).status).toBe("FINALIZED");
      await w.q(`DELETE FROM customer_balances WHERE id = $1`, [payment]);
      expect((await revert(w, orderId)).body.restoredTo).toBe("DRAFT");
    }));

  it("marks the bales of an invoiced order as sold on request of an administrator", () =>
    withFactoryWorld(async (w) => {
      const { orderId, bales } = await loadingWithBales(w, ["10.00", "10.00"]);
      const sync = (id = orderId, agent = w.agent) => agent.post(order(id, "/force-sync-bale-status")).send({});
      expect((await sync(MISSING)).status).toBe(404);
      expect((await sync()).body.message).toContain("must be VERIFIED or FINALIZED");
      await set(w, orderId, "status = 'FINALIZED'");
      expect((await sync()).body.message).toContain("must have an invoice number");
      await set(w, orderId, "invoice_number = 'INV-79'");
      expect((await sync(orderId, await w.agentFor("Factory Manager"))).status).toBe(403);
      await w.q(`UPDATE factory_bales SET status = 'SOLD' WHERE id = $1`, [bales[0].baleId]);
      expect((await sync()).body).toMatchObject({ updated: 1, total: 2 });
      expect((await sync()).body).toMatchObject({ updated: 0, total: 2 });
      await w.q(`DELETE FROM customer_order_bales WHERE order_id = $1`, [orderId]);
      expect((await sync()).body.message).toBe("Order has no bales");
    }));
});

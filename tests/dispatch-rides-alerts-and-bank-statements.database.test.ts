/** Truck rides, returning a sold bale to stock, the container planner, business alerts and bank statements, over HTTP. */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const DAY = "2026-05-01";
const MISSING = 2_147_481_900;
const customer = (w: FactoryWorld, code = "CU") =>
  w.one(`INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2, $3) RETURNING id`, [
    w.companyId,
    `${w.tag}${code}`,
    `Buyer ${code}`,
  ]);
const bale = (w: FactoryWorld, ref: string, status: string) =>
  w.one(
    `INSERT INTO factory_bales (company_id, reference_number, article_code, product_name, weight_kg, status) VALUES ($1, $2, 'A1', 'Shirts', 45, $3) RETURNING id`,
    [w.companyId, `${w.tag}${ref}`, status]
  );

describe("truck rides of a dispatch", () => {
  it("leave only with scanned bales, are locked once gone, and only an administrator reopens them with a reason", () =>
    withFactoryWorld(async (w) => {
      const buyer = await customer(w);
      const batch = (status: string) =>
        w.one(
          `INSERT INTO customer_dispatch_batches (company_id, customer_id, batch_date, batch_number, status) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
          [w.companyId, buyer, DAY, `${w.tag}${status}`, status]
        );
      const id = await batch("DRAFT");
      const add = (batchId: number) =>
        w.agent
          .post(`/api/factory/dispatch-batches/${batchId}/truck-rides`)
          .send({ truckPlate: "AB 12", driverName: "Moussa" });
      expect((await add(MISSING)).text).toContain("Batch not found");
      expect((await add(await batch("INVOICED"))).text).toContain("already invoiced");
      expect((await add(await batch("CANCELLED"))).text).toContain("cancelled");
      const [first, second] = [(await add(id)).body, (await add(id)).body];
      expect([first.rideNumber, second.rideNumber]).toEqual([1, 2]);
      const status = async () =>
        (await w.q(`SELECT status FROM customer_dispatch_batches WHERE id = $1`, [id]))[0].status;
      expect(await status()).toBe("LOADING");
      const edit = (ride: number, body: object) =>
        w.agent.patch(`/api/factory/dispatch-truck-rides/${ride}`).send(body);
      expect((await edit(MISSING, {})).status).toBe(404);
      const edited = await edit(first.id, {
        truckPlate: "CD 34",
        destination: "Port",
        notes: "early",
        driverName: null,
      });
      expect(edited.body).toMatchObject({ truckPlate: "CD 34", destination: "Port", notes: "early", driverName: null });

      const act = (ride: number, what: string, body: object = {}, agent = w.agent) =>
        agent.post(`/api/factory/dispatch-truck-rides/${ride}/${what}`).send(body);
      expect((await act(MISSING, "dispatch")).text).toContain("Ride not found");
      expect((await act(first.id, "dispatch")).text).toContain("Cannot dispatch a ride with no scanned bales");
      await w.q(
        `INSERT INTO customer_dispatch_bale_scans (company_id, batch_id, truck_ride_id, bale_id, bale_reference) VALUES ($1, $2, $3, $4, 'B1')`,
        [w.companyId, id, first.id, await bale(w, "B1", "RESERVED_FOR_DISPATCH")]
      );
      const gone = await act(first.id, "dispatch");
      expect(gone.status, gone.text).toBe(200);
      expect(gone.body.status).toBe("DISPATCHED");
      expect(gone.body.dispatchedAt).not.toBeNull();
      expect((await act(first.id, "dispatch")).text).toContain("already dispatched");
      expect((await edit(first.id, { notes: "x" })).body.message).toBe(
        "Cannot edit a dispatched ride. Reopen it first."
      );

      expect((await act(first.id, "reopen", {})).body.message).toContain("reason is required");
      expect((await act(second.id, "reopen", { reason: "wrong truck" })).text).toContain("Only DISPATCHED rides");
      await w.q(`UPDATE customer_dispatch_batches SET status = 'INVOICED' WHERE id = $1`, [id]);
      expect((await act(first.id, "reopen", { reason: "wrong truck" })).text).toContain("already invoiced");
      await w.q(`UPDATE customer_dispatch_batches SET status = 'LOADING' WHERE id = $1`, [id]);
      const back = await act(first.id, "reopen", { reason: "wrong truck" });
      expect(back.body).toMatchObject({ reopenReason: "wrong truck" });
      expect(back.body.status).not.toBe("DISPATCHED");
      await w.q(`UPDATE customer_dispatch_truck_rides SET status = 'CANCELLED' WHERE id = $1`, [second.id]);
      expect((await act(second.id, "dispatch")).text).toContain("Ride is cancelled");
      expect((await edit(second.id, { notes: "x" })).body.message).toBe("Ride is cancelled");
    }));
});

describe("returning an ordered bale to stock", () => {
  it("takes it off the order and its totals, but never the last one", () =>
    withFactoryWorld(async (w) => {
      const send = (id: number) => w.agent.post(`/api/factory/bales/${id}/return-to-stock`).send({});
      expect((await send(MISSING)).status).toBe(404);
      expect((await send(await bale(w, "FREE", "IN_STOCK"))).body.message).toContain("not allocated to an order");
      const loose = await bale(w, "LOOSE", "RESERVED");
      expect((await send(loose)).body).toMatchObject({ orderId: null });
      const [one, two] = [await bale(w, "ONE", "RESERVED_FOR_ORDER"), await bale(w, "TWO", "RESERVED_FOR_ORDER")];
      const order = await w.one(
        `INSERT INTO customer_orders (company_id, customer_id, order_date, invoice_number, status) VALUES ($1, $2, $3, $4, 'LOADING') RETURNING id`,
        [w.companyId, await customer(w), DAY, `${w.tag}INV`]
      );
      for (const id of [one, two])
        await w.q(
          `INSERT INTO customer_order_bales (order_id, bale_id, bale_reference, location_id, price_used, weight, article_code) VALUES ($1, $2, $3, $4, 30, 45, 'A1')`,
          [order, id, `${w.tag}${id}`, w.locationId]
        );
      const done = await send(one);
      expect(done.status, done.text).toBe(200);
      expect(
        await w.q(`SELECT id, status FROM factory_bales WHERE id = ANY($1) ORDER BY id`, [[loose, one, two]])
      ).toEqual([
        { id: loose, status: "IN_STOCK" },
        { id: one, status: "IN_STOCK" },
        { id: two, status: "RESERVED_FOR_ORDER" },
      ]);
      expect(
        await w.q(`SELECT bale_id, removed_by_username FROM customer_order_bale_removals WHERE order_id = $1`, [order])
      ).toEqual([{ bale_id: one, removed_by_username: w.username }]);
      expect(await w.q(`SELECT grand_total::float AS total FROM customer_orders WHERE id = $1`, [order])).toEqual([
        { total: 30 },
      ]);
      expect((await send(two)).status).toBe(400);
      expect(await w.q(`SELECT bale_id FROM customer_order_bales WHERE order_id = $1`, [order])).toEqual([
        { bale_id: two },
      ]);
    }));
});

describe("the container planner", () => {
  it("renames a plan and moves bales only between open containers with room", () =>
    withFactoryWorld(async (w) => {
      const plan = await w.one(
        `INSERT INTO factory_container_plans (company_id, name, capacity_bales) VALUES ($1, 'Week 1', 10) RETURNING id`,
        [w.companyId]
      );
      const box = (position: number, locked = false) =>
        w.one(
          `INSERT INTO factory_container_plan_containers (company_id, plan_id, name, position, capacity_bales, is_locked) VALUES ($1, $2, $3, $4, 10, $5) RETURNING id`,
          [w.companyId, plan, `Box ${position}`, position, locked]
        );
      const [from, to, shut] = [await box(0), await box(1), await box(2, true)];
      const line = (container: number, code: string, quantity: number) =>
        w.q(
          `INSERT INTO factory_container_plan_lines (company_id, plan_id, plan_container_id, article_code, product_name, planned_qty) VALUES ($1, $2, $3, $4, 'Shirts', $5)`,
          [w.companyId, plan, container, code, quantity]
        );
      await line(from, "A1", 9);
      await line(to, "B1", 4);
      const url = "/api/factory/v5/container-plans";
      const rename = (id: number | string, name: string) => w.agent.patch(`${url}/${id}`).send({ name });
      expect((await rename("x", "Week 2")).status).toBe(400);
      expect((await rename(plan, "  ")).body.message).toBe("Plan name is required");
      expect((await rename(MISSING, "Week 2")).status).toBe(404);
      expect((await rename(plan, "Week 2")).status).toBe(200);
      expect(await w.q(`SELECT name, revision FROM factory_container_plans WHERE id = $1`, [plan])).toEqual([
        { name: "Week 2", revision: 2 },
      ]);
      const move = (over: object, id = plan) =>
        w.agent
          .post(`${url}/${id}/move`)
          .send({ fromContainerId: from, toContainerId: to, articleCode: "A1", quantity: 6, ...over });
      const refusals: [object, number, number][] = [
        [{ quantity: 0 }, 400, plan],
        [{ toContainerId: from }, 400, plan],
        [{}, 404, MISSING],
        [{ toContainerId: MISSING }, 404, plan],
        [{ toContainerId: shut }, 409, plan],
        [{ quantity: 10 }, 409, plan],
        [{ quantity: 7 }, 409, plan],
      ];
      for (const [body, status, id] of refusals)
        expect((await move(body, id)).status, JSON.stringify(body)).toBe(status);
      expect((await move({ quantity: 7 })).body.message).toContain("Only 6 more bales fit");
      const lines = () =>
        w.q(
          `SELECT plan_container_id AS box, article_code AS code, planned_qty AS qty FROM factory_container_plan_lines WHERE plan_id = $1 ORDER BY plan_container_id, article_code`,
          [plan]
        );
      expect((await move({})).status).toBe(200);
      expect(await lines()).toEqual([
        { box: from, code: "A1", qty: 3 },
        { box: to, code: "A1", qty: 6 },
        { box: to, code: "B1", qty: 4 },
      ]);
      await w.q(`UPDATE factory_container_plan_containers SET capacity_bales = 20 WHERE id = $1`, [to]);
      expect((await move({ quantity: 3 })).status).toBe(200);
      expect(await lines()).toEqual([
        { box: to, code: "A1", qty: 9 },
        { box: to, code: "B1", qty: 4 },
      ]);
    }));
});

describe("business alerts", () => {
  it("open once for each problem, follow it as it changes, and close when it is gone", () =>
    withFactoryWorld(async (w) => {
      const item = await w.one(
        `INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, $2, 'Boots', 'PCS') RETURNING id`,
        [w.companyId, `${w.tag}IT`]
      );
      await w.q(
        `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value) VALUES ($1, $2, $3, -2, 4, -8)`,
        [w.companyId, w.locationId, item]
      );
      const ask = () =>
        w.q(
          `INSERT INTO approval_requests (company_id, action_type, requested_by_user_id, requested_by_username, status) VALUES ($1, 'x', $2, 'u', 'pending')`,
          [w.companyId, w.userId]
        );
      await ask();
      const cash = await w.one(
        `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, 'CASH', 'Main cash', 'Cash') RETURNING id`,
        [w.companyId]
      );
      const big = await w.one(
        `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount) VALUES ($1, $2, 'Payment', CURRENT_DATE, 60000) RETURNING id`,
        [w.companyId, `${w.tag}BIG`]
      );
      for (const amount of [60000, 55000])
        await w.q(
          `INSERT INTO voucher_entries (voucher_id, ledger_account_id, debit_amount, credit_amount, narration) VALUES ($1, $2, 0, $3, 'Rent')`,
          [big, cash, amount]
        );
      await w.q(
        `INSERT INTO import_batches (company_id, import_type, file_name, invalid_rows, status, uploaded_by_user_id, uploaded_by_username) VALUES ($1, 'stock', 'may.xlsx', 3, 'applied', $2, 'u')`,
        [w.companyId, w.userId]
      );
      const run = async () => {
        expect((await w.agent.post("/api/business-alerts/run-checks").send({})).status).toBe(200);
        const open: { id: number; alert_type: string; title: string; message: string }[] = (
          await w.agent.get("/api/business-alerts?status=open")
        ).body;
        return new Map(open.map((row) => [row.alert_type, row]));
      };
      const first = await run();
      expect(first.size).toBe(4);
      expect(first.get("approval_pending")?.title).toBe("1 pending approval request");
      expect(first.get("large_cash_withdrawal")).toMatchObject({ title: "Large withdrawal: 60,000" });
      expect(first.get("large_cash_withdrawal")?.message).toContain('"Rent" — 60,000 from Main cash');
      expect(first.get("import_errors")?.message).toBe("may.xlsx (3 errors)");
      expect([...first.values()].some((row) => row.message.includes("Boots (-2"))).toBe(true);
      expect((await w.agent.get("/api/business-alerts/summary")).body).toMatchObject({ info: 2 });
      await ask();
      await w.q(`UPDATE inventory SET quantity = 1, total_value = 4 WHERE stock_item_id = $1`, [item]);
      const second = await run();
      expect(second.size).toBe(3);
      expect(second.get("approval_pending")).toMatchObject({
        id: first.get("approval_pending")?.id,
        title: "2 pending approval requests",
      });
    }));
});

describe("bank statements", () => {
  const URL = "/api/accounting/cash-bank";

  it("are read and checked against their own balances without being stored", () =>
    withFactoryWorld(async (w) => {
      await w.q(`UPDATE companies SET company_type = 'erp' WHERE id = $1`, [w.companyId]);
      const developer = await w.agentFor("Developer");
      const account = await w.one(
        `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, 'BANK', 'Main bank', 'Bank') RETURNING id`,
        [w.companyId]
      );
      const send = (
        what: string,
        over: Record<string, string> = {},
        csv: string | null = `Date,Description,Amount\n${DAY},Deposit,100\n${DAY},Fee,-5\n`
      ) => {
        const fields = {
          accountKind: "ledger",
          accountId: String(account),
          currency: "USD",
          periodStart: DAY,
          periodEnd: "2026-05-31",
          openingBalance: "10",
          closingBalance: "105",
          ...over,
        };
        let req = developer.post(`${URL}/${what}`);
        for (const [name, value] of Object.entries(fields)) req = req.field(name, value);
        return csv === null ? req : req.attach("file", Buffer.from(csv), "may.csv");
      };
      expect((await send("preview", {}, null)).body.code).toBe("CASH_BANK_FILE_REQUIRED");
      expect((await send("preview", { openingBalance: "ten" })).body.code).toBe("CASH_BANK_REQUEST_INVALID");
      expect((await send("preview", {}, "nonsense")).status).toBe(400);
      expect((await send("preview", { accountId: String(MISSING) })).status).toBeGreaterThanOrEqual(400);
      const off = await send("preview", { closingBalance: "104" });
      expect(off.body).toMatchObject({ rowCount: 2, calculatedClosing: "105.000000", balanced: false });
      expect((await send("preview")).body.balanced).toBe(true);
      // Storing a statement is still closed to everyone; nothing was kept.
      expect((await send("import")).body.code).toBe("ACCOUNTING_READ_ONLY_ROLLOUT");
      const list = await developer.get(`${URL}/statements`).query({ accountKind: "ledger", accountId: account });
      expect(list.body).toEqual([]);
    }));
});

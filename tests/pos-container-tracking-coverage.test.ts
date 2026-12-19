/**
 * POS "containers on the way" routes through the real app inside one
 * rolled-back transaction: location assignment refusals, shop matching (and
 * the single-POS-location exception for unassigned containers), the
 * POS-only departure-date write with its strict body and date rules, and the
 * container detail with PO line quantities. Refusals leave the row unchanged.
 */
import { describe, expect, it } from "vitest";
import bcrypt from "bcryptjs";
import request from "supertest";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";

import { rolledBackApp, withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

type Agent = Awaited<ReturnType<FactoryWorld["agentFor"]>>;

/** A POS user assigned to `locationId` (or none), signed in with that assignment. */
async function posAgent(w: FactoryWorld, locationId: number | null): Promise<Agent> {
  const agent = await w.agentFor("POS");
  await w.q(
    `UPDATE user_company_roles SET assigned_location_id = $1
      WHERE company_id = $2 AND role = 'POS'
        AND user_id = (SELECT id FROM users WHERE username = (SELECT max(username) FROM users WHERE username LIKE $3))`,
    [locationId, w.companyId, `${w.tag.toLowerCase()}_u%`]
  );
  const set = await agent.post("/api/auth/set-company").send({ companyId: w.companyId });
  if (set.status !== 200) throw new Error(`set-company failed: ${set.status}`);
  return agent;
}

async function container(w: FactoryWorld, number: string, shopName: string | null, status = "OTW") {
  const supplierId = await w.one(
    `INSERT INTO suppliers (company_id, code, legal_name, email) VALUES ($1, $2, 'Mill', '') RETURNING id`,
    [w.companyId, `${w.tag}${number}`]
  );
  return w.one(
    `INSERT INTO containers (company_id, container_number, import_date, supplier_id, status, shop_name)
     VALUES ($1, $2, '2026-06-01', $3, $4, $5) RETURNING id`,
    [w.companyId, `${w.tag}${number}`, supplierId, status, shopName]
  );
}

const departure = async (w: FactoryWorld, id: number) =>
  (await w.q<{ d: string | null }>(`SELECT port_departure_date::text AS d FROM containers WHERE id = $1`, [id]))[0].d;

describe("POS containers on the way", () => {
  it("requires the POS role and an active assigned location", () =>
    withFactoryWorld(async (w) => {
      expect((await w.agent.get("/api/pos/containers-otw")).status).toBe(403);
      const unassigned = await posAgent(w, null);
      const res = await unassigned.get("/api/pos/containers-otw");
      expect(res.status).toBe(403);
      expect(res.body.message).toBe("No location is assigned to this POS user");

      const assigned = await posAgent(w, w.locationId);
      await w.q(`UPDATE locations SET active = false WHERE id = $1`, [w.locationId]);
      const inactive = await assigned.get("/api/pos/containers-otw");
      expect(inactive.status).toBe(403);
      expect(inactive.body.message).toBe("The assigned POS location is unavailable");
    }));

  it("lists only containers for the assigned shop, plus unassigned ones for a sole POS location", () =>
    withFactoryWorld(async (w) => {
      const mine = await container(w, "A", "  yard ");
      await container(w, "B", "Other Shop");
      const blank = await container(w, "C", null);
      await container(w, "D", "Yard", "Offloaded");
      const pos = await posAgent(w, w.locationId);
      const list = await pos.get("/api/pos/containers-otw");
      expect(list.status).toBe(200);
      expect(list.body.assignedLocation).toMatchObject({ id: w.locationId, name: "Yard" });
      expect(list.body.containers.map((c: { id: number }) => c.id).sort()).toEqual([mine, blank].sort());

      const second = await w.one(
        `INSERT INTO locations (company_id, code, name) VALUES ($1, $2, 'Depot') RETURNING id`,
        [w.companyId, `${w.tag}D2`]
      );
      await posAgent(w, second);
      const shared = await pos.get("/api/pos/containers-otw");
      expect(shared.body.containers.map((c: { id: number }) => c.id)).toEqual([mine]);
    }));

  it("shows container detail with PO quantities and refuses other shops", () =>
    withFactoryWorld(async (w) => {
      const mine = await container(w, "E", `${w.tag}L`);
      const other = await container(w, "F", "Elsewhere");
      const [{ supplier_id: supplierId }] = await w.q(`SELECT supplier_id FROM containers WHERE id = $1`, [mine]);
      const itemId = await w.one(
        `INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, $2, 'Bales', 'kg') RETURNING id`,
        [w.companyId, `${w.tag}SI`]
      );
      const otherCompany = await w.one(
        `INSERT INTO companies (code, name) VALUES ($1::varchar, $1::text) RETURNING id`,
        [`${w.tag}X`]
      );
      const foreignItem = await w.one(
        `INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, $2, 'Foreign', 'kg') RETURNING id`,
        [otherCompany, `${w.tag}FX`]
      );
      const poId = await w.one(
        `INSERT INTO purchase_orders (company_id, container_id, supplier_id, po_number, items_total, currency, status)
         VALUES ($1, $2, $3, $4, 0, 'USD', 'Open') RETURNING id`,
        [w.companyId, mine, supplierId, `${w.tag}PO`]
      );
      await w.q(
        `INSERT INTO po_line_items (po_id, stock_item_id, item_name, quantity, rate, line_total)
         VALUES ($1, $2, 'raw', 3, 1, 3), ($1, $3, '', 2.5, 1, 2.5)`,
        [poId, itemId, foreignItem]
      );
      // A separate legitimate PO in the same company may repeat an item.
      const secondPoId = await w.one(
        `INSERT INTO purchase_orders (company_id, container_id, supplier_id, po_number, items_total, currency, status)
         VALUES ($1, $2, $3, $4, 0, 'USD', 'Open') RETURNING id`,
        [w.companyId, mine, supplierId, `${w.tag}PO2`]
      );
      await w.q(
        `INSERT INTO po_line_items (po_id, stock_item_id, item_name, quantity, rate, line_total)
         VALUES ($1, $2, 'raw', 3, 1, 3)`,
        [secondPoId, itemId]
      );
      const pos = await posAgent(w, w.locationId);
      expect((await pos.get("/api/pos/containers-otw/abc")).status).toBe(400);
      expect((await pos.get(`/api/pos/containers-otw/${other}`)).status).toBe(404);
      const detail = await pos.get(`/api/pos/containers-otw/${mine}`);
      expect(detail.status).toBe(200);
      expect(detail.body.items).toEqual([
        { itemName: "Bales", itemCode: `${w.tag}SI`, quantity: expect.any(String) },
        { itemName: "Item", itemCode: "", quantity: expect.any(String) },
        { itemName: "Bales", itemCode: `${w.tag}SI`, quantity: expect.any(String) },
      ]);
      expect(detail.body.totalQty).toBe(8.5);
      const empty = await container(w, "G", "Yard");
      expect((await pos.get(`/api/pos/containers-otw/${empty}`)).body).toMatchObject({ items: [], totalQty: 0 });
    }));

  it("opens the listed Supplier Partner container from the assigned shop without exposing costs", () =>
    withFactoryWorld(async (w) => {
      const addSp = async (companyId: number, shop: string, suffix: string, status = "open") => {
        const id = await w.one(
          `INSERT INTO sp_containers (company_id, supplier_name, container_number, invoice_number, invoice_date, invoice_total_usd, status)
           VALUES ($1, 'Partner Mill', $2, $2, '2026-06-01', 400, $3) RETURNING id`,
          [companyId, `${w.tag}${suffix}`, status]
        );
        await w.q(
          `INSERT INTO sp_container_git_tracking (container_id, company_id, shop_name, number_plate) VALUES ($1,$2,$3,'TRK-26')`,
          [id, companyId, shop]
        );
        return id;
      };
      const mine = await addSp(w.companyId, "Yard", "SP");
      const otherShop = await addSp(w.companyId, "Another shop", "OTHER");
      const offloaded = await addSp(w.companyId, "Yard", "DONE", "offloaded");
      const otherCompanyId = await w.one(
        `INSERT INTO companies (code, name) VALUES ($1::varchar, $1::text) RETURNING id`,
        [`${w.tag}SP2`]
      );
      const foreign = await addSp(otherCompanyId, "Yard", "FOREIGN");
      await w.q(
        `INSERT INTO sp_container_lines (container_id, company_id, article_code, description, qty, unit_rate_usd)
         VALUES ($1,$2,'EG-1','Coats',12.5,44), ($1,$2,'EG-2',NULL,3,55), ($1,$3,'PRIVATE','Other company',99,88)`,
        [mine, w.companyId, otherCompanyId]
      );
      const pos = await posAgent(w, w.locationId);
      const list = await pos.get("/api/pos/containers-otw");
      expect(list.status, list.text).toBe(200);
      expect(list.body.containers.map((row: { id: number }) => row.id)).toEqual([-mine]);
      const detail = await pos.get(`/api/pos/containers-otw/-${mine}`);
      expect(detail.status, detail.text).toBe(200);
      expect(detail.body.container).toMatchObject({ id: -mine, supplierName: "Partner Mill", numberPlate: "TRK-26" });
      expect(detail.body.container).not.toHaveProperty("grandTotal");
      expect(detail.body.items).toEqual([
        { itemName: "Coats", itemCode: "EG-1", quantity: expect.any(String) },
        { itemName: "EG-2", itemCode: "EG-2", quantity: expect.any(String) },
      ]);
      expect(detail.body.totalQty).toBe(15.5);
      for (const id of [otherShop, offloaded, foreign]) {
        expect((await pos.get(`/api/pos/containers-otw/-${id}`)).status).toBe(404);
      }
      expect((await pos.get(`/api/pos/containers-otw/-${mine}abc`)).status).toBe(400);
      expect((await w.agent.get(`/api/pos/containers-otw/-${mine}`)).status).toBe(403);
      expect(
        (await pos.patch(`/api/pos/containers-otw/-${mine}/departure-date`).send({ portDepartureDate: "2026-06-02" }))
          .status
      ).toBe(400);
    }));

  it("shows only the destination PO and saves the linked physical container departure date", () =>
    withFactoryWorld(async (w) => {
      const tradeWorld = await createIntercompanyTradeWorld(w.client, { quantity: 784, separateSourceStock: true });
      const trade = await tradeWorld.trade();
      const companyId = tradeWorld.destinationCompanyId;
      const locationId = await tradeWorld.one(
        "INSERT INTO locations (company_id, code, name) VALUES ($1, $2, 'Depot') RETURNING id",
        [companyId, tradeWorld.tag]
      );
      await tradeWorld.q("UPDATE containers SET shop_name = 'Depot' WHERE id = $1", [trade.containerId]);
      const userId = await tradeWorld.otherUser([[companyId, "POS"]]);
      const password = "pos-linked-container-test-pass";
      const [{ username }] = await tradeWorld.q<{ username: string }>(
        "UPDATE users SET password = $1 WHERE id = $2 RETURNING username",
        [await bcrypt.hash(password, 4), userId]
      );
      await tradeWorld.q(
        "UPDATE user_company_roles SET assigned_location_id = $1 WHERE user_id = $2 AND company_id = $3",
        [locationId, userId, companyId]
      );
      const pos = request.agent(await rolledBackApp());
      const login = await pos
        .post("/api/auth/login")
        .set("X-Forwarded-For", "10.78.29.91")
        .send({ username, password });
      expect(login.status, login.text).toBe(200);
      const selected = await pos.post("/api/auth/set-company").send({ companyId });
      expect(selected.status, selected.text).toBe(200);
      const detail = await pos.get(`/api/pos/containers-otw/${trade.containerId}`);
      expect(detail.status, detail.text).toBe(200);
      expect(detail.body.totalQty).toBe(784);
      expect(detail.body.items).toEqual([
        { itemName: "Bales", itemCode: `SI-${tradeWorld.tag}`, quantity: expect.any(String) },
      ]);
      expect(Number(detail.body.items[0].quantity)).toBe(784);
      const url = `/api/pos/containers-otw/${trade.containerId}/departure-date`;
      const saved = await pos.patch(url).send({ portDepartureDate: "2026-06-02" });
      expect(saved.status, saved.text).toBe(200);
      expect(await departure(w, trade.containerId)).toBe("2026-06-02");
      const cleared = await pos.patch(url).send({ portDepartureDate: null });
      expect(cleared.status, cleared.text).toBe(200);
      expect(await departure(w, trade.containerId)).toBeNull();
      // Both underlying accounting PO lines still exist.
      const lines = await tradeWorld.q<{ quantity: string }>(
        "SELECT quantity::text FROM po_line_items WHERE po_id IN ($1, $2) ORDER BY id",
        [trade.sourcePoId, trade.destinationPoId]
      );
      expect(lines.map((line) => Number(line.quantity))).toEqual([784, 784]);
    }));

  it("lets only POS users set a valid, non-future departure date", () =>
    withFactoryWorld(async (w) => {
      const mine = await container(w, "H", "Yard");
      const other = await container(w, "I", "Elsewhere");
      const url = (id: number | string) => `/api/pos/containers-otw/${id}/departure-date`;
      expect((await w.agent.patch(url(mine)).send({ portDepartureDate: "2026-06-02" })).status).toBe(403);

      const pos = await posAgent(w, w.locationId);
      expect((await pos.patch(url("x")).send({ portDepartureDate: "2026-06-02" })).status).toBe(400);
      for (const body of [{}, { portDepartureDate: "2026-06-02", status: "Arrived" }, [1]]) {
        const res = await pos.patch(url(mine)).send(body);
        expect(res.body.message).toBe("Invalid request data");
      }
      for (const value of ["2026-02-30", "06/02/2026", 20260602, "2999-01-01"]) {
        const res = await pos.patch(url(mine)).send({ portDepartureDate: value });
        expect(res.status, String(value)).toBe(400);
      }
      expect((await pos.patch(url(other)).send({ portDepartureDate: "2026-06-02" })).status).toBe(404);
      expect(await departure(w, other)).toBeNull();

      const saved = await pos.patch(url(mine)).send({ portDepartureDate: "2026-06-02" });
      expect(saved.status).toBe(200);
      expect(saved.body).toMatchObject({ id: mine });
      expect(await departure(w, mine)).toBe("2026-06-02");
      expect((await pos.patch(url(mine)).send({ portDepartureDate: null })).status).toBe(200);
      expect(await departure(w, mine)).toBeNull();

      const unassigned = await container(w, "J", null);
      expect((await pos.patch(url(unassigned)).send({ portDepartureDate: "2026-06-03" })).status).toBe(200);
      expect(await departure(w, unassigned)).toBe("2026-06-03");
    }));
});

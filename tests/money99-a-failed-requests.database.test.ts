/** A request the database fails, or another user overtakes, changes nothing and says so. */
import { describe, expect, it } from "vitest";

import { registerVoucherJournalRoutes } from "../server/routes/vouchers/voucherJournalRoutes";
import { rowInserter } from "./helpers/insertRow";
import { routeAlone, whileChanging, whileFailing } from "./helpers/money99aRoute";
import { ledgerOf, linesOf, voucherOf } from "./helpers/money99aVoucher";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

describe("a database failure", () => {
  it("leaves no half-saved container plan", async () => {
    await withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      for (const n of [1, 2])
        await insert("factory_bales", {
          company_id: w.companyId,
          bale_code: `${w.tag}${n}`,
          reference_number: `${w.tag}${n}`,
          article_code: `${w.tag}A`,
          product_name: "Rags",
          erp_location_id: w.locationId,
          weight_kg: "25.000",
          cost_per_kg: "1.0000000",
          total_cost: "25.0000000",
          status: "IN_STOCK",
        });
      const plans = "/api/factory/v5/container-plans";
      const saved = () => w.q("SELECT id FROM factory_container_plans WHERE company_id = $1", [w.companyId]);
      const create = () => w.agent.post(plans).send({ capacityBales: 5, name: "June" });
      const failed = await whileFailing(w, /INSERT INTO factory_container_plan_containers/, create);
      expect(failed.status).toBe(500);
      expect(await saved()).toEqual([]);
      const optimize = () => w.agent.post(`${plans}/optimize`).send({ capacityBales: 5 });
      expect((await whileFailing(w, /factory_bales/, optimize)).status).toBe(500);
      expect((await create()).status).toBe(201);
      expect(await saved()).toHaveLength(1);
    });
  });

  it("does not report a stock reservation as made", async () => {
    await withFactoryWorld(async (w) => {
      const toggle = () =>
        w.agent
          .post("/api/factory/stock-allocation/reservations/toggle")
          .send({ proformaId: 2147483000, articleCode: "A" });
      const res = await whileFailing(w, /proforma_stock_reservations/, toggle);
      expect(res.status).toBe(500);
      expect(res.body).not.toHaveProperty("reserved");
      expect(await w.q("SELECT id FROM proforma_stock_reservations WHERE company_id = $1", [w.companyId])).toEqual([]);
    });
  });

  it("does not report the monthly rent rows as made", async () => {
    await withFactoryWorld(
      async (w) => {
        const res = await whileFailing(w, /property_contracts/, () =>
          w.agent.post("/api/erp/rental/run-monthly").send({})
        );
        expect(res.status).toBe(500);
        expect(res.body).not.toHaveProperty("ok");
      },
      { companyType: "erp" }
    );
  });
});

describe("a journal edit overtaken by another user", () => {
  async function edited(w: FactoryWorld, change: string, values: unknown[] = []) {
    const cash = await ledgerOf(w, "TILL", "Cash");
    const cost = await ledgerOf(w, "COST", "Expense");
    const id = await voucherOf(w, [
      [cost, "5", "0"],
      [cash, "0", "5"],
    ]);
    const res = await whileChanging(w, /savepoint|^begin/i, [change, [id, ...values]], () =>
      routeAlone(w, registerVoucherJournalRoutes)
        .patch(`/api/vouchers/${id}/journal`)
        .send({
          voucherDate: "2026-06-15",
          entries: [
            { accountType: "ledger", accountId: cost, type: "DR", amount: "9.00" },
            { accountType: "ledger", accountId: cash, type: "CR", amount: "9.00" },
          ],
        })
    );
    return {
      res,
      lines: await linesOf(w, id),
      original: [
        [cost, "5.00", "0.00"],
        [cash, "0.00", "5.00"],
      ],
    };
  }

  it("is refused when the voucher is gone", async () => {
    await withFactoryWorld(async (w) => {
      const { res, lines } = await edited(w, "DELETE FROM vouchers WHERE id = $1");
      expect(res.status, JSON.stringify(res.body)).toBeGreaterThanOrEqual(400);
      expect(res.body.message).toContain("Voucher not found");
      expect(lines).toEqual([]);
    });
  });

  it("is refused when the voucher now belongs to another company", async () => {
    await withFactoryWorld(async (w) => {
      const other = await rowInserter(w.one)("companies", {
        code: `${w.tag}O`,
        name: `${w.tag} other`,
        company_type: "erp",
      });
      const moved =
        "WITH off AS (SELECT set_config('session_replication_role', 'replica', true)) UPDATE vouchers SET company_id = $2 FROM off WHERE id = $1";
      const { res, lines, original } = await edited(w, moved, [other]);
      expect(res.body.message).toContain("belongs to a different company");
      expect(lines).toEqual(original);
    });
  });
});

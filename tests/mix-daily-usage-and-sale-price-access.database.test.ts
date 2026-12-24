/**
 * Kilograms used from a mix (closing it, or carrying the rest to a new mix at
 * the same cost), and who may open the sale prices behind the market analysis.
 */
import { describe, expect, it } from "vitest";

import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies, ok, type Reply } from "./helpers/routeReplies";

describe("daily usage of a mix", () => {
  it("closes a finished mix, carries the rest forward at the same cost and refuses mixes without evidence", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const supplier = await insert("factory_suppliers", { company_id: w.companyId, name: `${w.tag} Baler` });
      const mix = async (code: string, cost: string, sourced = true) => {
        const id = await insert("factory_mix_batches", {
          company_id: w.companyId,
          batch_code: code,
          batch_number: code,
          status: "OPEN",
          total_weight_kg: "50",
          used_kg: "0",
          cost_per_kg: cost,
          total_cost: String(50 * Number(cost)),
        });
        if (sourced)
          await insert("factory_mix_batch_sources", {
            mix_batch_id: id,
            supplier_id: supplier,
            weight_kg: "50",
            cost_per_kg: cost,
          });
        return id;
      };
      const [whole, part] = [await mix(`${w.tag}A`, "2"), await mix("FMB-2026-0007", "1.5")];
      const [bare, free] = [await mix(`${w.tag}B`, "2", false), await mix(`${w.tag}F`, "0")];
      const url = "/api/factory/mix-batches/consume";
      const usage = (batchId: number, kgUsed: string) => ({ usages: [{ batchId, kgUsed }], usedDate: "2026-06-10" });
      const refused = async (batchId: number, message: string) => {
        const res = await w.agent.post(url).send(usage(batchId, "10"));
        expect(res.status, res.text).toBeGreaterThanOrEqual(400);
        expect(res.status, res.text).toBeLessThan(500);
        expect(res.body.message).toContain(message);
      };
      await refused(bare, "lacks persisted material-source evidence");
      await refused(free, "has no supported recorded USD rate");
      const done = await ok(w, "post", url, {
        usedDate: "2026-06-10",
        operatorUser: "Ana",
        usages: [
          { batchId: whole, kgUsed: "50", notes: "all" },
          { batchId: part, kgUsed: 20 },
        ],
      });
      expect(done.results).toEqual([
        { batchId: whole, action: "closed", carryForwardId: null },
        {
          batchId: part,
          action: "carry_forward",
          carryForwardId: expect.any(Number),
          carryForwardCode: "FMB-2026-0008",
          leftoverKg: 30,
        },
      ]);
      const mixesNow = await w.q(
        `SELECT batch_code AS code, status, total_weight_kg::float8 AS kg, total_cost::float8 AS cost
           FROM factory_mix_batches WHERE id = ANY($1) ORDER BY id`,
        [[whole, part, bare, free, done.results[1].carryForwardId]]
      );
      expect(mixesNow).toEqual([
        { code: `${w.tag}A`, status: "CLOSED", kg: 50, cost: 100 },
        { code: "FMB-2026-0007", status: "CLOSED", kg: 50, cost: 75 },
        { code: `${w.tag}B`, status: "OPEN", kg: 50, cost: 100 },
        { code: `${w.tag}F`, status: "OPEN", kg: 50, cost: 0 },
        { code: "FMB-2026-0008", status: "CARRY_FORWARD", kg: 30, cost: 45 },
      ]);
      const usages = await w.q(
        `SELECT mix_batch_id AS id, kg_used::float8 AS kg, operator_user AS who FROM factory_daily_usages
          WHERE company_id = $1 ORDER BY id`,
        [w.companyId]
      );
      expect(usages).toEqual([
        { id: whole, kg: 50, who: "Ana" },
        { id: part, kg: 20, who: "Ana" },
      ]);
      const history = await ok(w, "get", `/api/factory/suppliers/${supplier}/mix-batch-history`);
      expect(history).toHaveLength(3);
      await expectReplies(w, [["get", "/api/factory/suppliers/x/mix-batch-history", null, 400, "Invalid id"]]);
    }));
});

describe("the sale prices behind the market analysis", () => {
  it("open only for ERP companies where the user may see the sales report", () =>
    withFactoryWorld(
      async (w) => {
        const insert = rowInserter(w.one);
        const company = async (name: string, company_type: string, role: string | null) => {
          const id = await insert("companies", { code: `${w.tag}${name}`, name: `${w.tag} ${name}`, company_type });
          if (role) await insert("user_company_roles", { user_id: w.userId, company_id: id, role });
          return id;
        };
        const ours = await company("Branch", "erp", "Admin");
        const shop = await company("Shop", "retail", "Admin");
        const till = await company("Till", "erp", "POS");
        const clerk = await company("Clerk", "erp", "Normal User");
        const foreign = await company("Foreign", "erp", null);
        const [one, many] = ["sale-prices", "export-sale-prices"].map(
          (path) => `/api/reports/item-market-analysis/${path}`
        );
        const item = await insert("stock_items", {
          company_id: w.companyId,
          code: `${w.tag}I`,
          name: "Jeans",
          uom: "PCS",
        });
        const dates = "startDate=2026-06-01&endDate=2026-06-30";
        await ok(w, "get", `${one}?companyId=${w.companyId}&stockItemId=${item}&${dates}`);
        const items = (...companyIds: number[]) => ({
          companyItems: companyIds.map((companyId) => ({ companyId, stockItemIds: [item, item] })),
        });
        await expectReplies(w, [
          ["post", many, items(ours), 403, "No report locations are available for this company"],
        ]);
        await insert("locations", { company_id: ours, code: `${w.tag}DP`, name: "Depot" });
        expect(await ok(w, "post", many, items(w.companyId, ours))).toEqual({ rows: [] });
        const refused = (companyId: number, message: string): Reply => ["post", many, items(companyId), 403, message];
        await expectReplies(w, [
          refused(shop, "Item Market Analysis is available for ERP companies only"),
          refused(till, "You do not have report access to"),
          refused(clerk, "You do not have Sales Report access in"),
          refused(foreign, "No access to one or more companies"),
          ["get", `${one}?stockItemId=x`, null, 400, "Invalid item sale price filters"],
          [
            "get",
            `${one}?companyId=${w.companyId}&stockItemId=${item}&startDate=2026-07-01&endDate=2026-06-01`,
            null,
            400,
            "Start date cannot be after end date",
          ],
          ["post", many, items(ours, ours), 400, "Invalid or repeated companies"],
          [
            "post",
            many,
            { ...items(ours), startDate: "2026-07-01", endDate: "2026-06-01" },
            400,
            "Start date cannot be after end date",
          ],
        ]);
      },
      { companyType: "erp" }
    ));
});

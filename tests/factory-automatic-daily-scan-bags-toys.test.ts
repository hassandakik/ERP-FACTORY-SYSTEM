import { describe, expect, it } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

const BASE = "/api/factory/daily-bale-scans";
const DATE = "2026-11-30";

describe("automatic Daily Scan for bags and toys", () => {
  it("records bag/toy production with Priority Loading off, keeps other exclusions, and refuses duplicates", () =>
    withFactoryWorld(async (w) => {
      const category = (name: string) =>
        w.one("INSERT INTO factory_categories (company_id, name) VALUES ($1, $2) RETURNING id", [w.companyId, name]);
      const bags = await category("BAGS & BELTS");
      const toys = await category("TOYS");
      const clothing = await category("CLOTHING");
      const product = (name: string, code: string, categoryId: number) =>
        w.one(
          `INSERT INTO factory_bale_products (company_id, code, article_code, name, category_id, production_price)
           VALUES ($1, $2, $2, $3, $4, 5) RETURNING id`,
          [w.companyId, w.tag + code, name, categoryId]
        );
      const bag = await product("HAND-BAG 25KG", "B", bags);
      const toy = await product("SOFT TOYS 12KG", "T", toys);
      const belt = await product("BELT 25KG", "L", bags);
      const shirt = await product("SHIRT 25KG", "S", clothing);
      const normal = await product("JOGGER 25KG", "J", clothing);
      await w.q(
        `INSERT INTO factory_settings (company_id, extra_settings) VALUES ($1, $2::jsonb)
         ON CONFLICT (company_id) DO UPDATE SET extra_settings = EXCLUDED.extra_settings`,
        [w.companyId, JSON.stringify({ nonBalePriorityProductIds: [bag, toy, belt, shirt] })]
      );
      const entry = await w.agent.post("/api/factory/stock-entry").send({
        erpLocationId: w.locationId,
        entryDate: DATE,
        items: [bag, toy, belt, shirt, normal].map((productId) => ({
          productId,
          quantity: productId === bag ? 2 : 1,
          weightPerBale: "25",
        })),
      });
      expect(entry.status, entry.text).toBe(200);
      expect(entry.body.autoPriorityAllocations).toEqual([]);
      const rows = await w.q<{ reference_number: string; article_code: string; scan_date: string }>(
        "SELECT reference_number, article_code, scan_date::text FROM factory_daily_bale_scans WHERE company_id = $1 ORDER BY reference_number",
        [String(w.companyId)]
      );
      expect(rows.map((r) => r.article_code)).toEqual([w.tag + "B", w.tag + "B", w.tag + "T"]);
      expect(rows.every((r) => r.scan_date === DATE)).toBe(true);
      const day = await w.agent.get(BASE).query({ date: DATE, profile: "day" });
      expect(day.status).toBe(200);
      expect(day.body).toHaveLength(4);
      expect(day.body.filter((r: { scan_id: number | null }) => r.scan_id != null)).toHaveLength(3);
      const produced = await w.agent.get(BASE + "/produced").query({ date: DATE });
      expect(produced.status).toBe(200);
      expect(produced.body).toHaveLength(4);
      const duplicate = await w.agent.post(BASE).send({ scanDate: DATE, referenceNumber: rows[0].reference_number });
      expect(duplicate.status).toBe(409);
      const [count] = await w.q<{ n: number }>(
        "SELECT count(*)::int AS n FROM factory_daily_bale_scans WHERE company_id = $1",
        [String(w.companyId)]
      );
      expect(count.n).toBe(3);
    }));
});

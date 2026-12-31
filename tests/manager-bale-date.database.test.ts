import { expect, it } from "vitest";
import { DEFAULT_COMPANY_TIME_ZONE } from "../shared/companyTimeZone";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

it("limits manager date corrections to today's presses still dated today and requires both tabs", async () => {
  await withFactoryWorld(async (w) => {
    await w.setRole("Manager");
    await w.q("INSERT INTO factory_user_profiles(company_id,user_id,display_name) VALUES ($1,$2,'Manager')", [
      w.companyId,
      w.userId,
    ]);
    const create = (suffix: string, pressAge: number, entryAge: number) =>
      w.one(
        `INSERT INTO factory_bales(company_id,reference_number,status,weight_kg,pressed_at,stock_entry_date)
         VALUES ($1,$2,'IN_STOCK',10,(now() AT TIME ZONE 'UTC') - $3::int * interval '1 day',
         (now() AT TIME ZONE $5)::date - $4::int) RETURNING id`,
        [w.companyId, w.tag + suffix, pressAge, entryAge, DEFAULT_COMPANY_TIME_ZONE]
      );
    const fresh = await create("A", 0, 0);
    const old = await create("B", 1, 0);
    const backdated = await create("C", 0, 1);
    const change = (ids: number[]) =>
      w.agent.patch("/api/factory/bales/bulk-date").send({ ids, stockEntryDate: "2025-01-01" });
    await change([fresh, old]).expect(403);
    await change([backdated]).expect(403);
    for (const tab of ["hide_tab_stockentry_entry", "hide_tab_stockentry_history"]) {
      await w.q("UPDATE factory_user_profiles SET hidden_cost_fields = ARRAY[$1::text] WHERE company_id = $2", [
        tab,
        w.companyId,
      ]);
      await change([fresh]).expect(403);
    }
    await w.q("UPDATE factory_user_profiles SET hidden_cost_fields = '{}' WHERE company_id = $1", [w.companyId]);
    const page = await w.agent
      .get("/api/factory/bales/stock-entry-history")
      .query({ pagination: 1, search: w.tag })
      .expect(200);
    expect(page.body.items).toContainEqual(
      expect.objectContaining({
        canEditDate: false,
        bales: expect.arrayContaining([
          expect.objectContaining({ id: fresh, canEditDate: true }),
          expect.objectContaining({ id: old, canEditDate: false }),
        ]),
      })
    );
    await change([fresh]).expect(200);
    await change([fresh]).expect(403);
  });
});

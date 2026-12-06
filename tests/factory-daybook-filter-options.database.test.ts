import { expect, it } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

const range = { startDate: "2026-09-14", endDate: "2026-09-14" };

it("uses the live bale date and its latest event author for both filter options and pages", async () => {
  await withFactoryWorld(async (w) => {
    const baleId = await w.one(
      `INSERT INTO factory_bales (company_id, reference_number, status, stock_entry_date)
       VALUES ($1, $2, 'IN_STOCK', $3) RETURNING id`,
      [w.companyId, w.tag, range.startDate]
    );
    const assertVisible = async (visible: boolean) => {
      const options = await w.agent
        .get("/api/factory/daybook")
        .query({ ...range, filterOptions: "true" })
        .expect(200);
      const page = await w.agent
        .get("/api/factory/daybook")
        .query({ ...range, pagination: 1 })
        .expect(200);
      expect(options.body.types).toEqual(visible ? ["BALE_STOCK_ENTRY"] : []);
      expect(page.body.total).toBe(visible ? 1 : 0);
      if (visible) {
        const row = page.body.items[0];
        expect(row.txType).toBe("BALE_STOCK_ENTRY");
        expect(JSON.parse(row.metaJson).bales.map((bale: { id: number }) => bale.id)).toEqual([baleId]);
      }
    };
    await assertVisible(true);
    await w.q(
      `INSERT INTO factory_user_profiles (company_id, user_id, display_name, hidden_cost_fields)
       VALUES ($1, $2, 'Daybook reader', ARRAY['daybook_own_only'])`,
      [w.companyId, w.userId]
    );
    await assertVisible(false);
    const actor = await w.q<{ id: string }>("INSERT INTO users (username,password) VALUES ($1,'unused') RETURNING id", [
      w.tag + "-other",
    ]);
    const log = async (createdBy: string | null, meta: string) =>
      w.q(
        `INSERT INTO factory_daybook_entries (company_id, tx_date, tx_type, description, created_by, meta_json)
       VALUES ($1,'2026-01-01','BALE_STOCK_ENTRY','Old audit event',$2,$3)`,
        [w.companyId, createdBy, meta]
      );
    const meta = JSON.stringify({ bales: [{ id: String(baleId) }, { id: baleId }] });
    await log(w.userId, meta);
    await log(null, "historical non-JSON metadata");
    await assertVisible(true);
    await log(actor[0].id, meta);
    await assertVisible(false);
    await log(null, meta);
    await assertVisible(true);
    await w.q("UPDATE factory_bales SET status = 'REMOVED' WHERE id = $1", [baleId]);
    await assertVisible(false);
  });
});

it("hides foreign, missing and deleted voucher references in pages and the type dropdown", async () => {
  await withFactoryWorld(async (w) => {
    const other = await w.one("INSERT INTO companies(code,name) VALUES ($1,'Other') RETURNING id", [w.tag + "-other"]);
    const voucher = async (company: number, number: string, deleted: boolean) =>
      w.one(
        `INSERT INTO vouchers(company_id,voucher_number,voucher_type,voucher_date,total_amount,description,deleted_at)
       VALUES ($1,$2,'Payment',$3,12.30,'Current voucher description',CASE WHEN $4 THEN now() END) RETURNING id`,
        [company, number, range.startDate, deleted]
      );
    const live = await voucher(w.companyId, w.tag + "-live", false);
    const foreign = await voucher(other, w.tag + "-foreign", false);
    const gone = await voucher(w.companyId, w.tag + "-deleted", true);
    for (const [type, ref] of [
      ["VISIBLE_PAYMENT", live],
      ["FOREIGN_PAYMENT", foreign],
      ["DELETED_PAYMENT", gone],
      ["MISSING_PAYMENT", -1],
    ] as const) {
      await w.q(
        `INSERT INTO factory_daybook_entries(company_id,tx_date,tx_type,description,reference_table,reference_id)
         VALUES($1,$2,$3,'Stale original text','vouchers',$4)`,
        [w.companyId, range.startDate, type, ref]
      );
    }
    for (const filters of [{}, { search: "Current voucher", minAmount: "12", maxAmount: "13" }]) {
      const options = await w.agent
        .get("/api/factory/daybook")
        .query({ ...range, ...filters, filterOptions: "true" })
        .expect(200);
      const page = await w.agent
        .get("/api/factory/daybook")
        .query({ ...range, ...filters, pagination: 1 })
        .expect(200);
      expect(options.body.types).toEqual(["VISIBLE_PAYMENT"]);
      expect(page.body.total).toBe(1);
      expect(page.body.items[0]).toMatchObject({
        txType: "VISIBLE_PAYMENT",
        referenceId: live,
        description: "Current voucher description",
        amountCurrency: "12.3",
      });
    }
  });
});

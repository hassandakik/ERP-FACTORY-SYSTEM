import { requirePresent } from "../server/lib/requirePresent";
import { describe, expect, it } from "vitest";
import { runtime, seedFixture, suffix, pool } from "./helpers/hmdReversalFixture";
describe("HMD canonical permanent linked receipt reversal", () => {
  it("preserves the original voucher and reverses exact stock/GIT with rollback, concurrency and replay", async () => {
    const fixture = await seedFixture(`final-${suffix}`);
    const app = runtime(fixture);
    await expect(app.preview(app.request(`reverse-${suffix}-foreign`), fixture.destinationCompanyId)).rejects.toThrow();
    const view = await app.preview(app.request(`reverse-${suffix}-final`));
    expect(view.plan.canonicalPlan).toMatchObject({
      accountingBasis: "git",
      landedCost: "100.00",
      localChargeTotal: "0.00",
      inventoryValue: "100.00",
      originalVouchers: [{ voucherId: fixture.receiptVoucherId }],
    });
    const pending = await app.prepare(view);
    await app.approve(pending);
    const location = await pool.query(
      "insert into locations(company_id,code,name) values($1,'LIMITED','Limited') returning id",
      [fixture.destinationCompanyId]
    );
    await pool.query("update user_company_roles set assigned_location_id=$3 where user_id=$1 and company_id=$2", [
      fixture.userId,
      fixture.destinationCompanyId,
      location.rows[0].id,
    ]);
    await expect(app.execute(view, pending)).rejects.toThrow();
    await pool.query("update user_company_roles set assigned_location_id=null where user_id=$1 and company_id=$2", [
      fixture.userId,
      fixture.destinationCompanyId,
    ]);
    const altered = structuredClone(view);
    altered.plan.canonicalPlan.rows[0].afterValue = "1.00";
    await expect(app.execute(altered, pending)).rejects.toThrow();
    await pool.query("UPDATE user_company_roles SET role='View Only' WHERE user_id=$1 AND company_id=$2", [
      fixture.userId,
      fixture.destinationCompanyId,
    ]);
    await expect(app.execute(view, pending)).rejects.toThrow();
    await pool.query("UPDATE user_company_roles SET role='Owner' WHERE user_id=$1 AND company_id=$2", [
      fixture.userId,
      fixture.destinationCompanyId,
    ]);
    await pool.query("UPDATE user_company_roles SET role='View Only' WHERE user_id=$1 AND company_id=$2", [
      fixture.approverId,
      fixture.sourceCompanyId,
    ]);
    await expect(app.execute(view, pending)).rejects.toThrow();
    await pool.query("UPDATE user_company_roles SET role='Owner' WHERE user_id=$1 AND company_id=$2", [
      fixture.approverId,
      fixture.sourceCompanyId,
    ]);
    await pool.query(
      `CREATE OR REPLACE FUNCTION hmd_force_linked_reversal_failure() RETURNS trigger LANGUAGE plpgsql AS $$
       BEGIN IF NEW.event_type='intercompany-linked-receipt-reversed' THEN RAISE EXCEPTION 'forced linked reversal rollback'; END IF; RETURN NEW; END $$`
    );
    await pool.query(
      "CREATE TRIGGER hmd_force_linked_reversal_failure BEFORE INSERT ON intercompany_audit_events FOR EACH ROW EXECUTE FUNCTION hmd_force_linked_reversal_failure()"
    );
    await expect(app.execute(view, pending)).rejects.toThrow();
    const unchanged = await pool.query(
      `SELECT
        (SELECT count(*)::int FROM intercompany_audit_events WHERE event_key=$1) AS events,
        (SELECT deleted_at FROM vouchers WHERE id=$2) AS original_deleted,
        (SELECT quantity::text FROM inventory WHERE company_id=$3 AND location_id=$4 LIMIT 1) AS quantity,
        (SELECT total_value::text FROM inventory WHERE company_id=$3 AND location_id=$4 LIMIT 1) AS value`,
      [
        `ic-linked-receipt-reversed:${fixture.receiptId}`,
        fixture.receiptVoucherId,
        fixture.destinationCompanyId,
        fixture.locationId,
      ]
    );
    expect(unchanged.rows[0]).toMatchObject({
      events: 0,
      original_deleted: null,
      quantity: "1.000",
      value: "100.00",
    });
    await pool.query("DROP TRIGGER hmd_force_linked_reversal_failure ON intercompany_audit_events");
    await pool.query("DROP FUNCTION hmd_force_linked_reversal_failure() CASCADE");

    const competing = await app.preview(app.request(`reverse-${suffix}-competing`));
    const competingPending = await app.prepare(competing);
    await app.approve(competingPending);
    const race = await Promise.allSettled([app.execute(view, pending), app.execute(competing, competingPending)]);
    expect(race.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(race.filter((result) => result.status === "rejected")).toHaveLength(1);
    const winner =
      race[0].status === "fulfilled"
        ? { view, pending, result: race[0].value }
        : { view: competing, pending: competingPending, result: race[1].status === "fulfilled" ? race[1].value : null };
    expect(winner.result).toMatchObject({ status: "committed", replayed: false });
    expect(await app.execute(winner.view, winner.pending)).toMatchObject({
      receiptId: requirePresent(winner.result).receiptId,
      replayed: true,
    });
    const evidence = await pool.query(
      `SELECT
        (SELECT count(*)::int FROM intercompany_audit_events WHERE event_key=$1) AS events,
        (SELECT deleted_at FROM vouchers WHERE id=$2) AS original_deleted,
        (SELECT count(*)::int FROM vouchers WHERE id=(SELECT (payload->>'receiptReversalVoucherId')::int
          FROM intercompany_audit_events WHERE event_key=$1)) AS reversal_vouchers,
        (SELECT quantity::text FROM inventory WHERE company_id=$3 AND location_id=$4 LIMIT 1) AS quantity,
        (SELECT total_value::text FROM inventory WHERE company_id=$3 AND location_id=$4 LIMIT 1) AS value`,
      [
        `ic-linked-receipt-reversed:${fixture.receiptId}`,
        fixture.receiptVoucherId,
        fixture.destinationCompanyId,
        fixture.locationId,
      ]
    );
    expect(evidence.rows[0]).toMatchObject({
      events: 1,
      original_deleted: null,
      reversal_vouchers: 1,
      quantity: "0.000",
      value: "0.00",
    });
    const parity = await pool.query(
      `WITH reversed AS (
         SELECT (payload->>'receiptReversalVoucherId')::int AS id
         FROM intercompany_audit_events WHERE event_key=$1
       )
       SELECT e.ledger_account_id,ROUND(sum(e.debit_amount-e.credit_amount),2)::text AS net
       FROM voucher_entries e,reversed r WHERE e.voucher_id IN ($2,r.id)
       GROUP BY e.ledger_account_id ORDER BY e.ledger_account_id`,
      [`ic-linked-receipt-reversed:${fixture.receiptId}`, fixture.receiptVoucherId]
    );
    expect(parity.rows).toHaveLength(2);
    expect(parity.rows.every((row) => row.net === "0.00")).toBe(true);
  }, 120_000);
});

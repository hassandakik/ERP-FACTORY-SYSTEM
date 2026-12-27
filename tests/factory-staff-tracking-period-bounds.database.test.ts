/**
 * The weekly/monthly Production Targets rollup reads bales, saved days and
 * attendance by date. Rows just outside the period, a bale created on another
 * day than its production day, and workers outside every planner group must
 * not change the figures.
 */
import { expect, it } from "vitest";
import { loadProductionPeriodSummary } from "../server/services/factory/productionPeriodSummary";
import { loadProducedByWorker } from "../server/services/factory/staff-tracking/factoryStaffTrackingQueries";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

it("rolls up only the period's days, for planner workers stored as numbers or text", () =>
  withFactoryWorld(async (w) => {
    const worker = (name: string) =>
      w.one(
        `INSERT INTO factory_workers (company_id, full_name, active, date_joined) VALUES ($1,$2,TRUE,'2026-01-01') RETURNING id`,
        [w.companyId, name]
      );
    const [amina, bilal, outsider] = [await worker("Amina"), await worker("Bilal"), await worker("Outsider")];
    await w.q("INSERT INTO factory_worker_categories (company_id, name, worker_ids) VALUES ($1,'A',$2), ($1,'B',$3)", [
      w.companyId,
      JSON.stringify([amina]),
      JSON.stringify([String(bilal), amina]),
    ]);
    let seq = 0;
    const bale = (finalizedBy: number, date: string | null, created = "2026-06-10 09:00", finalized = created) =>
      w.q(
        `INSERT INTO factory_bales (company_id, reference_number, status, finalized_by, stock_entry_date, created_at, finalized_at)
         VALUES ($1,$2,'IN_STOCK',$3,$4,$5,$6)`,
        [w.companyId, `${w.tag}-${++seq}`, finalizedBy, date, created, finalized]
      );
    // 2026-06-08 is a Monday.
    await bale(amina, "2026-06-08", "2026-05-01 09:00");
    await bale(amina, "2026-06-12", "2026-07-01 09:00");
    await bale(amina, "2026-06-07");
    await bale(amina, "2026-06-15");
    await bale(amina, null);
    await bale(bilal, "2026-06-09");
    await bale(outsider, "2026-06-09");
    const day = (person: number, date: string, target: number) =>
      w.q(
        `INSERT INTO factory_staff_tracking_entries (company_id, page_type, period_type, period_start, period_end, person_type, person_id, target_bales, target_overridden)
         VALUES ($1,'production','daily',$2,$2,'worker',$3,$4,TRUE)`,
        [w.companyId, date, person, target]
      );
    await day(amina, "2026-06-08", 5);
    await day(amina, "2026-06-13", 7);
    await day(amina, "2026-06-06", 100);
    await day(amina, "2026-06-15", 100);
    await w.q(
      `INSERT INTO factory_attendance (company_id, worker_id, attendance_date, status)
       VALUES ($1,$2,'2026-06-08','Absent'), ($1,$2,'2026-06-06','Absent'), ($1,$2,'2026-06-15','Absent')`,
      [w.companyId, amina]
    );

    const week = await loadProductionPeriodSummary(w.companyId, "2026-06-08", "2026-06-14", [amina, bilal, outsider]);
    expect([...week.keys()].sort((a, b) => a - b)).toEqual([amina, bilal]);
    expect(week.get(amina)).toMatchObject({
      targetBales: 12,
      absentTargetBales: 5,
      producedBales: 2,
      absentDays: 1,
      days: 6,
    });
    expect(week.get(bilal)).toMatchObject({ targetBales: null, producedBales: 1, absentDays: 0, days: 6 });

    const produced = await loadProducedByWorker(w.companyId, "2026-06-08", "2026-06-12", [amina, bilal]);
    expect(Object.fromEntries(produced)).toEqual({ [amina]: 2, [bilal]: 1 });
    // Bales of the closed previous day count today only when finalized after it closed.
    await bale(amina, "2026-06-07", "2026-06-07 09:00", "2026-06-07 20:00");
    await bale(amina, "2026-06-07", "2026-06-07 09:00", "2026-06-07 10:00");
    const carried = await loadProducedByWorker(w.companyId, "2026-06-08", "2026-06-08", [amina], {
      date: "2026-06-07",
      endedAt: "2026-06-07 18:00",
    });
    expect(carried.get(amina)).toBe(3);
  }));

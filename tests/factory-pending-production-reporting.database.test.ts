import { expect, it } from "vitest";
import { pendingBaleReference } from "@shared/pendingBaleReferences";
import { loadPendingProductionCredits } from "../server/services/factory/pendingProductionReporting";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

it("includes FIN work in production history and targets without posting inventory or duplicating REF", () =>
  withFactoryWorld(async (w) => {
    const date = "2026-12-28";
    const worker = await w.one(
      "INSERT INTO factory_workers (company_id, full_name) VALUES ($1,'IMRAN ALI') RETURNING id",
      [w.companyId]
    );
    const category = await w.one(
      "INSERT INTO factory_categories (company_id, name) VALUES ($1,'SUMMER') RETURNING id",
      [w.companyId]
    );
    const product = await w.one(
      "INSERT INTO factory_bale_products (company_id, code, name, category_id) VALUES ($1,'CCR','CCR WHITE 40KG',$2) RETURNING id",
      [w.companyId, category]
    );
    await w.q("INSERT INTO factory_worker_categories (company_id, name, worker_ids) VALUES ($1,'Line 1',$2)", [
      w.companyId,
      JSON.stringify([worker]),
    ]);
    const id = await w.one(
      `
      INSERT INTO factory_pending_bales (company_id, erp_location_id, request_id, request_index, details, created_at)
      VALUES ($1,$2,$3,0,$4,'2026-12-28 09:00+02') RETURNING id
    `,
      [
        w.companyId,
        w.locationId,
        w.tag,
        JSON.stringify({
          productId: product,
          productName: "CCR WHITE 40KG",
          articleCode: "CCR",
          weightKg: "40",
          finalizedBy: worker,
          workerName: "IMRAN ALI",
          productionDate: date,
        }),
      ]
    );
    const queryHistory = () =>
      w.agent
        .get("/api/factory/bales/stock-entry-history")
        .query({ startDate: date, endDate: date, pagination: 1, scopeDate: 1 })
        .expect(200);
    const summary = () => w.agent.get("/api/factory/bales/daily-summary").query({ date }).expect(200);
    const before = await queryHistory();
    expect(before.body).toMatchObject({
      totalBales: 1,
      totalWeight: 40,
      items: [
        {
          workerId: worker,
          canEditDate: false,
          bales: [{ id: -id, referenceNumber: pendingBaleReference(id), status: "PENDING", canEditDate: false }],
        },
      ],
    });
    expect((await summary()).body).toEqual([{ category: "summer", count: 1, totalKg: "40.000" }]);
    expect(await loadPendingProductionCredits(w.companyId, date, date)).toEqual([
      { date, workerId: worker, producedBales: 1 },
    ]);
    expect(await w.q("SELECT id FROM factory_bales WHERE company_id=$1", [w.companyId])).toEqual([]);

    // The normal finalization transaction inserts the physical REF and marks
    // the FIN row finalized atomically. Production reads must count only REF.
    const ref = w.tag + "-REF";
    await w.q(
      "INSERT INTO factory_bales (company_id, reference_number, product_id, erp_location_id, finalized_by, stock_entry_date, weight_kg, category, status) VALUES ($1,$2,$3,$4,$5,$6,40,'SUMMER','IN_STOCK')",
      [w.companyId, ref, product, w.locationId, worker, date]
    );
    await w.q("UPDATE factory_pending_bales SET finalized_at=now(), final_reference=$2 WHERE id=$1", [id, ref]);
    const after = await queryHistory();
    expect(after.body).toMatchObject({
      totalBales: 1,
      totalWeight: 40,
      items: [{ bales: [{ referenceNumber: ref, status: "IN_STOCK" }] }],
    });
    expect(await loadPendingProductionCredits(w.companyId, date, date)).toEqual([]);
  }));

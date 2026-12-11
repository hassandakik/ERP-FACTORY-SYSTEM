/**
 * GET /api/lookup/reference/:referenceNumber, the bale provenance stage
 * (server/routes/bale-reprint-and-settings/lookupBaleByReference.ts), in one rolled-back company per test.
 *
 * Pinned: a label with no production bale whose reference matches two bales
 * after normalization is refused as ambiguous (409) rather than guessing; a
 * resolved bale reports its finalizing worker, location, pressing batch, mix
 * batch and the containers it was made from (with or without a supplier);
 * among the orders it sits on, the best status wins (unknown statuses rank
 * last), a LOADING order marks the bale as in loading, and only booking-info
 * roles see the booking info.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

let seq = 0;

const label = (w: FactoryWorld, reference: string, productionBaleId: number | null = null) =>
  w.q(
    `INSERT INTO bale_label_prints (company_id, reference_number, article_code, approx_weight_kg, production_bale_id)
     VALUES ($1, $2, 'ART', 50, $3)`,
    [w.companyId, reference, productionBaleId]
  );

const bale = (w: FactoryWorld, reference: string, extra: Record<string, unknown> = {}) => {
  const columns = ["company_id", "reference_number", "status", ...Object.keys(extra)];
  const values = [w.companyId, reference, "IN_STOCK", ...Object.values(extra)];
  return w.one(
    `INSERT INTO factory_bales (${columns.join(", ")}) VALUES (${values.map((_, i) => `$${i + 1}`).join(", ")})
     RETURNING id`,
    values
  );
};

async function order(w: FactoryWorld, status: string, baleId: number, reference: string, customerId: number) {
  const orderId = await w.one(
    `INSERT INTO customer_orders (company_id, customer_id, order_date, status, booking_info, invoice_number)
     VALUES ($1, $2, '2026-06-01', $3, 'BK-7', $4) RETURNING id`,
    [w.companyId, customerId, status, `${w.tag}-INV${++seq}`]
  );
  await w.q(
    `INSERT INTO customer_order_bales (order_id, bale_id, bale_reference, location_id, price_used, weight)
     VALUES ($1, $2, $3, $4, 1.5, 50)`,
    [orderId, baleId, reference, w.locationId]
  );
  return orderId;
}

const lookup = (agent: FactoryWorld["agent"], reference: string) =>
  agent.get(`/api/lookup/reference/${encodeURIComponent(reference)}`);

describe("bale reference lookup provenance", () => {
  it("refuses a label whose reference matches two bales after normalization", () =>
    withFactoryWorld(async (w) => {
      const reference = `${w.tag}-AMB`;
      await bale(w, reference);
      await bale(w, ` ${reference.toLowerCase()} `);
      await label(w, reference);
      const res = await lookup(w.agent, reference);
      expect(res.status).toBe(409);
      expect(res.body).toEqual({ message: "Reference number not found", code: "AMBIGUOUS_REFERENCE" });
    }));

  it("traces a bale to its worker, location, pressing and mix batches and source containers", () =>
    withFactoryWorld(async (w) => {
      const supplierId = await w.one(
        `INSERT INTO factory_suppliers (company_id, name) VALUES ($1, 'Mpho') RETURNING id`,
        [w.companyId]
      );
      const mix = await w.one(
        `INSERT INTO factory_mix_batches (company_id, batch_code, status) VALUES ($1, $2, 'ACTIVE') RETURNING id`,
        [w.companyId, `${w.tag}-MB`]
      );
      const containers: number[] = [];
      for (const [n, owner] of [
        ["A", supplierId],
        ["B", null],
      ] as const) {
        const id = await w.one(
          `INSERT INTO factory_containers (company_id, container_number, supplier_id, status) VALUES ($1, $2, $3, 'OFFLOADED')
           RETURNING id`,
          [w.companyId, `${w.tag}-${n}`, supplierId]
        );
        containers.push(id);
        await w.q(`INSERT INTO factory_mix_batch_sources (mix_batch_id, container_id, weight_kg) VALUES ($1, $2, $3)`, [
          mix,
          id,
          owner ? "120" : null,
        ]);
        // A container's supplier can be cleared after its stock was mixed.
        if (!owner) await w.q(`UPDATE factory_containers SET supplier_id = NULL WHERE id = $1`, [id]);
      }
      const pressing = await w.one(
        `INSERT INTO factory_pressing_batches (company_id, mix_batch_id, status, expected_count) VALUES ($1, $2, 'DONE', 4)
         RETURNING id`,
        [w.companyId, mix]
      );
      const worker = await w.one(
        `INSERT INTO factory_workers (company_id, full_name) VALUES ($1, 'Thandi') RETURNING id`,
        [w.companyId]
      );
      const reference = `${w.tag}-PROV`;
      const baleId = await bale(w, reference, {
        finalized_by: worker,
        erp_location_id: w.locationId,
        pressing_batch_id: pressing,
      });
      await label(w, reference, baleId);

      const res = await lookup(w.agent, reference);
      expect(res.status).toBe(200);
      expect(res.body.baleInfo).toMatchObject({ id: baleId, workerName: "Thandi", status: "IN_STOCK" });
      expect(res.body.locationInfo).toMatchObject({ id: w.locationId, name: "Yard" });
      expect(res.body.pressingBatch).toMatchObject({ id: pressing, expectedCount: 4 });
      expect(res.body.mixBatch).toMatchObject({ id: mix, batchCode: `${w.tag}-MB` });
      const used = new Map(res.body.containers_used.map((c: { id: number }) => [c.id, c]));
      expect(used.get(containers[0])).toMatchObject({ supplierName: "Mpho", weightKgUsed: "120.000" });
      expect(used.get(containers[1])).toMatchObject({ supplierName: null, weightKgUsed: null });
      expect(res.body.loadedOnOrder).toBeNull();
    }));

  it("reports the best-status order, marks LOADING, and hides booking info from other roles", () =>
    withFactoryWorld(async (w) => {
      const customerId = await w.one(
        `INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2, 'Kabwe Traders') RETURNING id`,
        [w.companyId, `${w.tag}-CU`]
      );
      const reference = `${w.tag}-ORD`;
      const baleId = await bale(w, reference, { worker_name: "Stored Name" });
      await label(w, reference, baleId);
      await order(w, "ON_HOLD", baleId, reference, customerId);
      await order(w, "CANCELLED", baleId, reference, customerId);
      const loading = await order(w, "LOADING", baleId, reference, customerId);
      await order(w, "SOMETHING_ELSE", baleId, reference, customerId);

      const admin = await lookup(w.agent, reference);
      expect(admin.status).toBe(200);
      expect(admin.body.baleInfo).toMatchObject({
        workerName: "Stored Name",
        isInLoadingOrder: true,
        status: "LOADING",
      });
      expect(admin.body.loadedOnOrder).toMatchObject({
        orderId: loading,
        status: "LOADING",
        bookingInfo: "BK-7",
        canViewBookingInfo: true,
        customerName: "Kabwe Traders",
        scannedBy: null,
      });

      const viewer = await lookup(await w.agentFor("Viewer"), reference);
      expect(viewer.status).toBe(200);
      expect(viewer.body.loadedOnOrder).toMatchObject({
        orderId: loading,
        bookingInfo: null,
        canViewBookingInfo: false,
      });
    }));

  it("ignores deleted orders and prefers a finalized order over a loading one", () =>
    withFactoryWorld(async (w) => {
      const customerId = await w.one(
        `INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2, 'Ndola Ltd') RETURNING id`,
        [w.companyId, `${w.tag}-CU`]
      );
      const reference = `${w.tag}-FIN`;
      const baleId = await bale(w, reference);
      await label(w, reference, baleId);
      const deleted = await order(w, "FINALIZED", baleId, reference, customerId);
      await w.q(`UPDATE customer_orders SET deleted_at = NOW() WHERE id = $1`, [deleted]);
      await order(w, "LOADING", baleId, reference, customerId);
      const finalized = await order(w, "FINALIZED", baleId, reference, customerId);
      const res = await lookup(w.agent, reference);
      expect(res.body.loadedOnOrder).toMatchObject({ orderId: finalized, status: "FINALIZED" });
      expect(res.body.baleInfo.isInLoadingOrder).toBe(false);
      expect(res.body.baleInfo.status).toBe("SOLD");
    }));
});

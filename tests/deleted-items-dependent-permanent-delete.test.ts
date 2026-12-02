/**
 * Delete Forever for Deleted Items whose records have dependents (Factory
 * containers, mix batches, customer orders), over HTTP in a rolled-back world:
 * only an already soft-deleted record of the selected company is removed; the
 * container's receipts, tracking, raw stock and charges go with it; a mix
 * batch's own sources are removed while downstream history is detached, not
 * deleted; an order's lines, charges and bale history go with it; restrictive
 * foreign keys outside the known schema are cleared from the live catalog; and
 * a remaining non-FK blocker is reported with PostgreSQL's reason.
 */
import { afterAll, describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { closeTestServer } from "./setup";

afterAll(() => closeTestServer());

const forever = (w: FactoryWorld, type: string, id: number) =>
  w.agent.delete(`/api/deleted-items/${type}/${id}/permanent`).send({});

async function container(w: FactoryWorld, suffix: string, deleted = true, companyId = w.companyId) {
  return w.one(
    `INSERT INTO factory_containers (company_id, container_number, status, deleted_at)
     VALUES ($1, $2, 'OFFLOADED', CASE WHEN $3::boolean THEN now() END) RETURNING id`,
    [companyId, `${w.tag}${suffix}`, deleted]
  );
}

async function mixBatch(w: FactoryWorld, suffix: string, deleted = false) {
  return w.one(
    `INSERT INTO factory_mix_batches (company_id, batch_code, batch_number, status, total_weight_kg, used_kg, deleted_at)
     VALUES ($1, $2::text, $2::text, 'OPEN', '100', '0', CASE WHEN $3::boolean THEN now() END) RETURNING id`,
    [w.companyId, `${w.tag}${suffix}`, deleted]
  );
}

const count = async (w: FactoryWorld, sql: string, params: unknown[]) =>
  Number((await w.q<{ n: number }>(sql, params))[0].n);

describe("Delete Forever for records with dependents", () => {
  it("removes a deleted container with its receipts, tracking, raw stock and charges, and only that one", () =>
    withFactoryWorld(async (w) => {
      const supplierId = await w.one(
        `INSERT INTO factory_suppliers (company_id, name) VALUES ($1, 'Del') RETURNING id`,
        [w.companyId]
      );
      const id = await container(w, "C1", false);
      await w.q(`UPDATE factory_containers SET supplier_id = $1 WHERE id = $2`, [supplierId, id]);
      await w.q(
        `INSERT INTO factory_container_receipts (company_id, container_id, receipt_date, received_kg, cumulative_received_kg)
         VALUES ($1, $2, '2026-06-01', 10, 10)`,
        [w.companyId, id]
      );
      await w.q(`INSERT INTO factory_container_tracking_events (container_id) VALUES ($1)`, [id]);
      await w.q(
        `INSERT INTO factory_raw_stock (company_id, container_id, received_kg, used_kg) VALUES ($1, $2, '10', '0')`,
        [w.companyId, id]
      );
      await w.q(
        `INSERT INTO factory_offload_additional_charges (company_id, container_id, description, amount, fx_rate_confirmed)
         VALUES ($1, $2, 'Late', '5', true)`,
        [w.companyId, id]
      );
      const batch = await mixBatch(w, "MB");
      await w.q(
        `INSERT INTO factory_mix_batch_sources (mix_batch_id, container_id, weight_kg, source_type, supplier_id)
         VALUES ($1, $2, '10', 'CONTAINER', $3)`,
        [batch, id, supplierId]
      );
      // Moved to Deleted Items once its history exists.
      await w.q(`UPDATE factory_containers SET deleted_at = now() WHERE id = $1`, [id]);

      // A live container and another company's deleted container are not touched.
      const live = await container(w, "LIVE", false);
      const otherCompany = await w.one(
        `INSERT INTO companies (code, name) VALUES ($1::varchar, $1::text) RETURNING id`,
        [`${w.tag}X`]
      );
      const foreign = await container(w, "FOREIGN", true, otherCompany);
      for (const refused of [live, foreign]) {
        const res = await forever(w, "factoryContainer", refused);
        expect(res.status, res.text).toBe(404);
        expect(await count(w, `SELECT count(*)::int AS n FROM factory_containers WHERE id = $1`, [refused])).toBe(1);
      }

      const res = await forever(w, "factoryContainer", id);
      expect(res.status, res.text).toBe(200);
      for (const table of [
        "SELECT count(*)::int AS n FROM factory_containers WHERE id = $1",
        "SELECT count(*)::int AS n FROM factory_container_receipts WHERE container_id = $1",
        "SELECT count(*)::int AS n FROM factory_container_tracking_events WHERE container_id = $1",
        "SELECT count(*)::int AS n FROM factory_raw_stock WHERE container_id = $1",
        "SELECT count(*)::int AS n FROM factory_offload_additional_charges WHERE container_id = $1",
        "SELECT count(*)::int AS n FROM factory_mix_batch_sources WHERE container_id = $1",
      ]) {
        expect(await count(w, table, [id]), table).toBe(0);
      }
      // The batch that consumed it stays.
      expect(await count(w, `SELECT count(*)::int AS n FROM factory_mix_batches WHERE id = $1`, [batch])).toBe(1);
    }));

  it("removes a deleted mix batch's own sources but only detaches the history built on it", () =>
    withFactoryWorld(async (w) => {
      const supplierId = await w.one(
        `INSERT INTO factory_suppliers (company_id, name) VALUES ($1, 'Mix') RETURNING id`,
        [w.companyId]
      );
      const deleted = await mixBatch(w, "OLD");
      await w.q(
        `INSERT INTO factory_mix_batch_sources (mix_batch_id, weight_kg, source_type, supplier_id)
         VALUES ($1, '10', 'CONTAINER', $2)`,
        [deleted, supplierId]
      );
      const downstream = await mixBatch(w, "NEW");
      await w.q(`UPDATE factory_mix_batches SET carry_forward_from_id = $1 WHERE id = $2`, [deleted, downstream]);
      const bale = await w.one(
        `INSERT INTO factory_bales (company_id, reference_number, mix_batch_id, status) VALUES ($1, $2, $3, 'IN_STOCK') RETURNING id`,
        [w.companyId, `${w.tag}B`, deleted]
      );
      // Moved to Deleted Items after the later history was built on it.
      await w.q(`UPDATE factory_mix_batches SET deleted_at = now() WHERE id = $1`, [deleted]);

      const res = await forever(w, "factoryMixBatch", deleted);
      expect(res.status, res.text).toBe(200);
      expect(await count(w, `SELECT count(*)::int AS n FROM factory_mix_batches WHERE id = $1`, [deleted])).toBe(0);
      expect(
        await count(w, `SELECT count(*)::int AS n FROM factory_mix_batch_sources WHERE mix_batch_id = $1`, [deleted])
      ).toBe(0);
      const [next] = await w.q(`SELECT carry_forward_from_id FROM factory_mix_batches WHERE id = $1`, [downstream]);
      expect(next.carry_forward_from_id).toBeNull();
      const [kept] = await w.q(`SELECT mix_batch_id FROM factory_bales WHERE id = $1`, [bale]);
      expect(kept.mix_batch_id).toBeNull();
    }));

  it("refuses to erase a mix batch a later batch consumed, naming it, until that batch is erased", () =>
    withFactoryWorld(async (w) => {
      const consumed = await mixBatch(w, "UP");
      const downstream = await mixBatch(w, "DOWN");
      const downstreamSource = await w.one(
        `INSERT INTO factory_mix_batch_sources (mix_batch_id, source_batch_id, source_id, weight_kg, source_type)
         VALUES ($1, $2, $2, '5', 'BATCH') RETURNING id`,
        [downstream, consumed]
      );
      await w.q(`UPDATE factory_mix_batches SET deleted_at = now() WHERE id = $1`, [consumed]);

      // The later batch's raw material came from this batch: its source row
      // cannot lose that owner, so the delete is refused before any write.
      const refused = await forever(w, "factoryMixBatch", consumed);
      expect(refused.status, refused.text).toBe(409);
      expect(refused.body).toMatchObject({ code: "MIX_BATCH_CONSUMED_BY_LATER_BATCH", consumers: [`${w.tag}DOWN`] });
      expect(refused.body.message).toContain(`${w.tag}DOWN`);
      expect(await count(w, `SELECT count(*)::int AS n FROM factory_mix_batches WHERE id = $1`, [consumed])).toBe(1);
      const [source] = await w.q(`SELECT source_batch_id FROM factory_mix_batch_sources WHERE id = $1`, [
        downstreamSource,
      ]);
      expect(source.source_batch_id).toBe(consumed);

      // Still refused while the later batch only sits in Deleted Items.
      await w.q(`UPDATE factory_mix_batches SET deleted_at = now() WHERE id = $1`, [downstream]);
      expect((await forever(w, "factoryMixBatch", consumed)).status).toBe(409);

      // Erasing the later batch first removes its sources; then this batch can go.
      const later = await forever(w, "factoryMixBatch", downstream);
      expect(later.status, later.text).toBe(200);
      const erased = await forever(w, "factoryMixBatch", consumed);
      expect(erased.status, erased.text).toBe(200);
      expect(await count(w, `SELECT count(*)::int AS n FROM factory_mix_batches WHERE id = $1`, [consumed])).toBe(0);
    }));

  it("removes a deleted customer order with its lines and charges", () =>
    withFactoryWorld(async (w) => {
      const customerId = await w.one(
        `INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2, 'Buyer') RETURNING id`,
        [w.companyId, `${w.tag}CU`]
      );
      const order = await w.one(
        `INSERT INTO customer_orders (company_id, customer_id, order_date, deleted_at) VALUES ($1, $2, '2026-06-01', now()) RETURNING id`,
        [w.companyId, customerId]
      );
      await w.q(
        `INSERT INTO customer_order_lines (order_id, article_code, bale_name, price_per_bale, total_price, total_weight, weight_per_bale)
         VALUES ($1, 'A1', 'Shirts', 10, 10, 40, 40)`,
        [order]
      );
      await w.q(`INSERT INTO customer_order_charges (order_id, name, amount) VALUES ($1, 'Freight', 5)`, [order]);

      const res = await forever(w, "customerOrder", order);
      expect(res.status, res.text).toBe(200);
      expect(await count(w, `SELECT count(*)::int AS n FROM customer_orders WHERE id = $1`, [order])).toBe(0);
      expect(await count(w, `SELECT count(*)::int AS n FROM customer_order_lines WHERE order_id = $1`, [order])).toBe(
        0
      );
      expect(await count(w, `SELECT count(*)::int AS n FROM customer_order_charges WHERE order_id = $1`, [order])).toBe(
        0
      );
    }));

  it("clears restrictive references the schema does not know about", () =>
    withFactoryWorld(async (w) => {
      // A table left behind by an old migration: one optional and one required
      // restrictive reference to the container (rolled back with the world).
      await w.q(`CREATE TABLE deleted_items_drift_probe (
        id serial PRIMARY KEY,
        optional_container_id integer REFERENCES factory_containers(id) ON DELETE RESTRICT,
        required_container_id integer NOT NULL REFERENCES factory_containers(id) ON DELETE NO ACTION
      )`);
      const id = await container(w, "DRIFT");
      const keeper = await container(w, "KEEP", false);
      await w.q(
        `INSERT INTO deleted_items_drift_probe (optional_container_id, required_container_id) VALUES ($1, $2), ($2, $1)`,
        [id, keeper]
      );

      const res = await forever(w, "factoryContainer", id);
      expect(res.status, res.text).toBe(200);
      // The optional reference is detached; the row that required the container is removed.
      expect(await w.q(`SELECT optional_container_id, required_container_id FROM deleted_items_drift_probe`)).toEqual([
        { optional_container_id: null, required_container_id: keeper },
      ]);
    }));

  it("reports PostgreSQL's reason when something other than a foreign key blocks the delete", () =>
    withFactoryWorld(async (w) => {
      await w.q(`CREATE FUNCTION deleted_items_block_probe() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'container is archived by policy' USING ERRCODE = 'P0001'; END $$`);
      await w.q(`CREATE TRIGGER deleted_items_block_probe BEFORE DELETE ON factory_containers
        FOR EACH ROW EXECUTE FUNCTION deleted_items_block_probe()`);
      const id = await container(w, "BLOCK");

      const res = await forever(w, "factoryContainer", id);
      expect(res.status).toBe(500);
      expect(res.body).toMatchObject({ code: "P0001" });
      expect(res.body.message).toContain("container is archived by policy");
      expect(await count(w, `SELECT count(*)::int AS n FROM factory_containers WHERE id = $1`, [id])).toBe(1);
    }));
});

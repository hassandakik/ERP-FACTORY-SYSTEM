/**
 * DELETE /api/factory/customers/:id and POST /api/factory/customers/:id/restore
 * answer another company's customer exactly like a missing one (404, the same
 * message as PUT), so a caller cannot learn which ids exist elsewhere, and
 * leave that customer untouched. The same-company path still works.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function foreignCustomer(w: FactoryWorld, deleted: boolean) {
  const other = await w.one(
    `INSERT INTO companies (code, name, company_type) VALUES ($1::varchar, $1::text, 'factory') RETURNING id`,
    [`${w.tag}O`]
  );
  const id = await w.one(
    `INSERT INTO customers (company_id, code, legal_name, deleted_at)
     VALUES ($1, $2, 'Foreign Buyer', CASE WHEN $3::boolean THEN now() END) RETURNING id`,
    [other, `${w.tag}FC`, deleted]
  );
  return id;
}

describe("factory customer delete/restore company scope", () => {
  it("DELETE answers 404 for another company's customer and leaves it live", () =>
    withFactoryWorld(async (w) => {
      const foreign = await foreignCustomer(w, false);
      const res = await w.agent.delete(`/api/factory/customers/${foreign}`).send({});
      expect(res.status).toBe(404);
      expect(res.body.message).toBe("Customer not found");
      const [row] = await w.q(`SELECT deleted_at FROM customers WHERE id = $1`, [foreign]);
      expect(row.deleted_at).toBeNull();
    }));

  it("restore answers 404 for another company's customer and leaves it deleted", () =>
    withFactoryWorld(async (w) => {
      const foreign = await foreignCustomer(w, true);
      const res = await w.agent.post(`/api/factory/customers/${foreign}/restore`).send({});
      expect(res.status).toBe(404);
      expect(res.body.message).toBe("Customer not found");
      const [row] = await w.q(`SELECT deleted_at FROM customers WHERE id = $1`, [foreign]);
      expect(row.deleted_at).not.toBeNull();
    }));

  it("deletes and restores the company's own customer", () =>
    withFactoryWorld(async (w) => {
      const own = await w.one(
        `INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2, 'Own Buyer') RETURNING id`,
        [w.companyId, `${w.tag}C`]
      );
      const deleted = await w.agent.delete(`/api/factory/customers/${own}`).send({});
      expect(deleted.status).toBe(200);
      const [afterDelete] = await w.q(`SELECT deleted_at FROM customers WHERE id = $1`, [own]);
      expect(afterDelete.deleted_at).not.toBeNull();

      const restored = await w.agent.post(`/api/factory/customers/${own}/restore`).send({});
      expect(restored.status).toBe(200);
      const [afterRestore] = await w.q(`SELECT deleted_at FROM customers WHERE id = $1`, [own]);
      expect(afterRestore.deleted_at).toBeNull();
    }));
});

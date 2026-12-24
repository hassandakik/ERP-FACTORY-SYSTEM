/**
 * Rental unit writes (server/routes/rental/units-contracts/units-write.ts) on
 * the factory rental prefix through the real app, one rolled-back transaction
 * per test: create (duplicate unit number -> 409, nothing written), location
 * group rename (validation, not found, unchanged, collision, success with one
 * audit row per unit), field edits (not found, audited old/new values) and the
 * soft delete (refused while a contract is active).
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const BASE = "/api/factory/rental";
let seq = 0;

async function unit(w: FactoryWorld, group = "MAIN", fields: { companyId?: number; unitType?: string } = {}) {
  return w.one(
    `INSERT INTO property_units (company_id, unit_number, unit_type, location_group, module)
     VALUES ($1, $2, $3, $4, 'FACTORY') RETURNING id`,
    [fields.companyId ?? w.companyId, `${w.tag}-U${++seq}`, fields.unitType ?? "SHOP", group]
  );
}

const groupOf = async (w: FactoryWorld, id: number) =>
  (await w.q<{ location_group: string }>(`SELECT location_group FROM property_units WHERE id = $1`, [id]))[0]
    .location_group;

const audits = (w: FactoryWorld, action: string) =>
  w.q<{ record_id: string; changes: Record<string, { old: unknown; new: unknown }> }>(
    `SELECT record_id, changes FROM audit_log WHERE company_id = $1 AND table_name = 'property_units' AND action = $2
     ORDER BY id`,
    [w.companyId, action]
  );

describe("create rental unit", () => {
  it("creates an audited unit and refuses a duplicate unit number with 409 and no second row", () =>
    withFactoryWorld(async (w) => {
      const body = { unitNumber: `${w.tag}-NEW`, unitType: "SHOP", locationGroup: "Main" };
      const created = await w.agent.post(`${BASE}/units`).send(body);
      expect(created.status).toBe(200);
      expect(created.body).toMatchObject({ unitNumber: `${w.tag}-NEW`, module: "FACTORY", companyId: w.companyId });
      expect((await audits(w, "create")).map((a) => Number(a.record_id))).toEqual([created.body.id]);

      const duplicate = await w.agent.post(`${BASE}/units`).send(body);
      expect(duplicate.status).toBe(409);
      expect(duplicate.body.message).toBe("A shop with this unit number already exists in this company.");
      const rows = await w.q(`SELECT id FROM property_units WHERE company_id = $1 AND unit_number = $2`, [
        w.companyId,
        `${w.tag}-NEW`,
      ]);
      expect(rows).toHaveLength(1);
      expect(await audits(w, "create")).toHaveLength(1);
    }));

  it("reports a stale id sequence as 409 instead of a raw primary-key error", () =>
    withFactoryWorld(async (w) => {
      const existing = await unit(w);
      const [{ seq: sequence, last }] = await w.q<{ seq: string; last: string }>(
        `SELECT pg_get_serial_sequence('property_units', 'id') AS seq,
                (SELECT last_value FROM property_units_id_seq)::text AS last`
      );
      // setval is not transactional, so put the sequence back afterwards.
      await w.q(`SELECT setval($1, $2, false)`, [sequence, existing]);
      try {
        const res = await w.agent
          .post(`${BASE}/units`)
          .send({ unitNumber: `${w.tag}-SEQ`, unitType: "SHOP", locationGroup: "Main" });
        expect(res.status).toBe(409);
        expect(res.body.message).toBe("The shop ID sequence needs repair. Please contact an administrator.");
      } finally {
        await w.q(`SELECT setval($1, GREATEST($2::bigint, (SELECT MAX(id) FROM property_units)))`, [sequence, last]);
      }
      expect(await w.q(`SELECT 1 FROM property_units WHERE unit_number = $1`, [`${w.tag}-SEQ`])).toHaveLength(0);
    }));

  it("refuses a body that misses required fields before writing", () =>
    withFactoryWorld(async (w) => {
      const res = await w.agent.post(`${BASE}/units`).send({ unitType: "SHOP" });
      expect(res.status).toBe(400);
      expect(await w.q(`SELECT 1 FROM property_units WHERE company_id = $1`, [w.companyId])).toHaveLength(0);
    }));
});

describe("rename a location group", () => {
  const rename = (w: FactoryWorld, id: number, locationGroup: unknown) =>
    w.agent.patch(`${BASE}/units/${id}`).send({ renameGroup: true, locationGroup });

  it("refuses a missing, blank or over-long name without changing units", () =>
    withFactoryWorld(async (w) => {
      const id = await unit(w);
      const missing = await w.agent.patch(`${BASE}/units/${id}`).send({ renameGroup: true });
      expect(missing.status).toBe(400);
      expect(missing.body.message).toBe("A location group name is required");
      for (const name of ["   ", "X".repeat(121)]) {
        const res = await rename(w, id, name);
        expect(res.status).toBe(400);
        expect(res.body.message).toBe("Location group name must be 1-120 characters");
      }
      expect(await groupOf(w, id)).toBe("MAIN");
      expect(await audits(w, "update")).toHaveLength(0);
    }));

  it("returns 404 for a unit of another company", () =>
    withFactoryWorld(async (w) => {
      const other = await w.one(
        `INSERT INTO companies (code, name, company_type) VALUES ($1::varchar, $1::text, 'factory') RETURNING id`,
        [`${w.tag}O`]
      );
      const foreign = await unit(w, "MAIN", { companyId: other });
      const res = await rename(w, foreign, "NORTH");
      expect(res.status).toBe(404);
      expect(await groupOf(w, foreign)).toBe("MAIN");
    }));

  it("reports zero updates when the normalised name is unchanged", () =>
    withFactoryWorld(async (w) => {
      const id = await unit(w);
      const res = await rename(w, id, "  main ");
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ locationGroup: "MAIN", updatedCount: 0 });
      expect(await audits(w, "update")).toHaveLength(0);
    }));

  it("refuses a name another group of the same unit type already uses", () =>
    withFactoryWorld(async (w) => {
      const id = await unit(w, "MAIN");
      await unit(w, "NORTH");
      const res = await rename(w, id, "north");
      expect(res.status).toBe(409);
      expect(res.body.message).toBe("This location group already exists. Choose another name.");
      expect(await groupOf(w, id)).toBe("MAIN");
      expect(await audits(w, "update")).toHaveLength(0);
    }));

  it("renames every unit of the group and type, audits each, and leaves other types alone", () =>
    withFactoryWorld(async (w) => {
      const a = await unit(w, "MAIN");
      const b = await unit(w, "MAIN");
      const warehouse = await unit(w, "MAIN", { unitType: "WAREHOUSE" });
      const res = await rename(w, a, "south wing");
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ locationGroup: "SOUTH WING", updatedCount: 2 });
      expect([await groupOf(w, a), await groupOf(w, b), await groupOf(w, warehouse)]).toEqual([
        "SOUTH WING",
        "SOUTH WING",
        "MAIN",
      ]);
      const rows = await audits(w, "update");
      expect(rows.map((r) => Number(r.record_id)).sort()).toEqual([a, b].sort());
      expect(rows[0].changes).toEqual({ locationGroup: { old: "MAIN", new: "SOUTH WING" } });
    }));
});

describe("edit rental unit fields", () => {
  it("returns 404 for a missing unit and writes no audit", () =>
    withFactoryWorld(async (w) => {
      const res = await w.agent.patch(`${BASE}/units/2147483000`).send({ notes: "x" });
      expect(res.status).toBe(404);
      expect(await audits(w, "update")).toHaveLength(0);
    }));

  it("updates only allowed fields and audits old and new values", () =>
    withFactoryWorld(async (w) => {
      const id = await unit(w);
      const res = await w.agent.patch(`${BASE}/units/${id}`).send({ size: "40m2", sortOrder: 3, active: false });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id, size: "40m2", sortOrder: 3, active: false });
      const [row] = await audits(w, "update");
      expect(row.changes).toEqual({
        size: { old: null, new: "40m2" },
        sortOrder: { old: 0, new: 3 },
        active: { old: true, new: false },
      });
    }));

  it("answers 409 for a unit number already in use and keeps the unit unchanged", () =>
    withFactoryWorld(async (w) => {
      const id = await unit(w);
      const other = await unit(w);
      const [{ unit_number: taken }] = await w.q<{ unit_number: string }>(
        `SELECT unit_number FROM property_units WHERE id = $1`,
        [other]
      );
      await w.q("SAVEPOINT unit_dup");
      const res = await w.agent.patch(`${BASE}/units/${id}`).send({ unitNumber: taken });
      await w.q("ROLLBACK TO SAVEPOINT unit_dup");
      expect(res.status).toBe(409);
      expect((await w.q(`SELECT unit_number FROM property_units WHERE id = $1`, [id]))[0].unit_number).not.toBe(taken);
    }));
});

describe("delete rental unit", () => {
  it("refuses while a contract is active, then deactivates once it ended", () =>
    withFactoryWorld(async (w) => {
      const id = await unit(w);
      const contractId = await w.one(
        `INSERT INTO property_contracts (company_id, unit_id, tenant_name, start_date, rental_amount, module)
         VALUES ($1, $2, 'Tenant', '2026-01-01', 100, 'FACTORY') RETURNING id`,
        [w.companyId, id]
      );
      const refused = await w.agent.delete(`${BASE}/units/${id}`).send({});
      expect(refused.status).toBe(400);
      expect(refused.body.message).toBe("Cannot delete: unit has active contract. End contract first.");
      expect((await w.q(`SELECT active FROM property_units WHERE id = $1`, [id]))[0].active).toBe(true);
      expect(await audits(w, "delete")).toHaveLength(0);

      await w.q(`UPDATE property_contracts SET status = 'ENDED' WHERE id = $1`, [contractId]);
      const removed = await w.agent.delete(`${BASE}/units/${id}`).send({});
      expect(removed.status).toBe(200);
      expect((await w.q(`SELECT active FROM property_units WHERE id = $1`, [id]))[0].active).toBe(false);
      const [row] = await audits(w, "delete");
      expect(row.changes).toEqual({ active: { old: true, new: false } });
    }));
});

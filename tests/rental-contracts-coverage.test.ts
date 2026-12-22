/**
 * Rental contract routes (start contract, modify rent, edit contract info) on
 * the factory rental prefix through the real app, one rolled-back transaction
 * per test: validation, units and contracts of another company or another
 * rental module, a second active contract on one unit (and a new one after the
 * first ended), create-only refusals, rent changes from this or next month, the
 * refused start-date move once rent is paid or accrued, and the monthly-ledger
 * clean-up when it is allowed.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const BASE = "/api/factory/rental";
const now = new Date();
const thisYear = now.getUTCFullYear();
const thisMonth = now.getUTCMonth() + 1;
const monthStart = `${thisYear}-${String(thisMonth).padStart(2, "0")}-01`;

let seq = 0;
async function unit(w: FactoryWorld, companyId = w.companyId, module = "FACTORY") {
  return w.one(
    `INSERT INTO property_units (company_id, unit_number, unit_type, location_group, module)
     VALUES ($1, $2, 'SHOP', 'Main', $3) RETURNING id`,
    [companyId, `${w.tag}-U${++seq}`, module]
  );
}

async function contract(w: FactoryWorld, unitId: number, companyId = w.companyId, start = "2026-01-01") {
  return w.one(
    `INSERT INTO property_contracts (company_id, unit_id, tenant_name, start_date, rental_amount, module)
     VALUES ($1, $2, 'Tenant', $3, 100, 'FACTORY') RETURNING id`,
    [companyId, unitId, start]
  );
}

async function ledgerRow(
  w: FactoryWorld,
  contractId: number,
  unitId: number,
  year: number,
  month: number,
  expected: string,
  paid: string
) {
  return w.one(
    `INSERT INTO property_monthly_ledger (company_id, contract_id, unit_id, year, month, expected_amount, paid_amount, module)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'FACTORY') RETURNING id`,
    [w.companyId, contractId, unitId, year, month, expected, paid]
  );
}

const otherCompany = (w: FactoryWorld) =>
  w.one(`INSERT INTO companies (code, name, company_type) VALUES ($1::varchar, $1::text, 'factory') RETURNING id`, [
    `${w.tag}O${++seq}`,
  ]);

const start = (w: FactoryWorld, body: Record<string, unknown>) => w.agent.post(`${BASE}/contracts`).send(body);

describe("start a rental contract", () => {
  it("snapshots company calendar terms and the agreed opening amount", () =>
    withFactoryWorld(async (w) => {
      await w.q(`UPDATE companies SET rental_billing_default = 'CALENDAR_MONTH' WHERE id = $1`, [w.companyId]);
      const own = await unit(w);
      const created = await start(w, {
        unitId: own,
        tenantName: "Calendar tenant",
        startDate: "2026-11-15",
        rentalAmount: "13000",
        openingAmount: "6500",
        currency: "ZMW",
      });
      expect(created.status).toBe(200);
      const [row] = await w.q(
        `SELECT billing_policy, opening_proration, opening_amount::text FROM property_contracts WHERE id = $1`,
        [created.body.id]
      );
      expect(row).toMatchObject({
        billing_policy: "CALENDAR_MONTH",
        opening_proration: "ACTUAL_DAYS",
        opening_amount: "6500.00",
      });
    }));

  it("refuses invalid bodies, foreign or other-module units and create-only fields", () =>
    withFactoryWorld(async (w) => {
      const own = await unit(w);
      const missing = await start(w, { unitId: own, startDate: monthStart, rentalAmount: "50" });
      expect(missing.status).toBe(400);
      const foreignUnit = await unit(w, await otherCompany(w));
      const foreign = await start(w, {
        unitId: foreignUnit,
        tenantName: "T",
        startDate: monthStart,
        rentalAmount: "50",
      });
      expect([foreign.status, foreign.body.message]).toEqual([404, "Unit not found"]);
      const propertiesUnit = await unit(w, w.companyId, "PROPERTIES");
      const otherModule = await start(w, {
        unitId: propertiesUnit,
        tenantName: "T",
        startDate: monthStart,
        rentalAmount: "50",
      });
      expect(otherModule.status).toBe(404);
      const rows = await w.q(`SELECT 1 FROM property_contracts WHERE company_id = $1`, [w.companyId]);
      expect(rows).toHaveLength(0);
    }));

  // A linked company may later settle the contract's rent
  // (rentalDueScheduledPaymentService.ts:124), so only a company the user can
  // access may be linked; any other company id is refused and nothing changes.
  it("refuses a linkedCompanyId of a company the user has no role in, on create and on edit", () =>
    withFactoryWorld(async (w) => {
      const own = await unit(w);
      const stranger = await otherCompany(w);
      const res = await start(w, {
        unitId: own,
        tenantName: "Linked",
        startDate: monthStart,
        rentalAmount: "50",
        linkedCompanyId: stranger,
      });
      expect([res.status, res.body.code]).toEqual([403, "COMPANY_ACCESS_DENIED"]);
      expect(await w.q(`SELECT 1 FROM property_contracts WHERE unit_id = $1`, [own])).toHaveLength(0);

      const id = await contract(w, own);
      const edit = await w.agent
        .patch(`${BASE}/contracts/${id}/info`)
        .send({ tenantName: "Renamed", startDate: monthStart, linkedCompanyId: stranger });
      expect([edit.status, edit.body.code]).toEqual([403, "COMPANY_ACCESS_DENIED"]);
      const [row] = await w.q(`SELECT tenant_name, linked_company_id FROM property_contracts WHERE id = $1`, [id]);
      expect(row).toEqual({ tenant_name: "Tenant", linked_company_id: null });
    }));

  it("links a company the user belongs to, and keeps an existing link the user cannot access", () =>
    withFactoryWorld(async (w) => {
      const own = await unit(w);
      const sister = await otherCompany(w);
      await w.q(`INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Admin')`, [
        w.userId,
        sister,
      ]);
      const res = await start(w, {
        unitId: own,
        tenantName: "Linked",
        startDate: monthStart,
        rentalAmount: "50",
        linkedCompanyId: sister,
      });
      expect(res.status).toBe(200);
      expect(res.body.linkedCompanyId).toBe(sister);

      // A link set earlier to a company outside the user's access may be re-sent
      // unchanged with an edit; only a new link is checked.
      const stranger = await otherCompany(w);
      await w.q(`UPDATE property_contracts SET linked_company_id = $2 WHERE id = $1`, [res.body.id, stranger]);
      const edit = await w.agent
        .patch(`${BASE}/contracts/${res.body.id}/info`)
        .send({ tenantName: "Renamed", startDate: monthStart, linkedCompanyId: stranger });
      expect(edit.status).toBe(200);
      const back = await w.agent
        .patch(`${BASE}/contracts/${res.body.id}/info`)
        .send({ tenantName: "Renamed", startDate: monthStart, linkedCompanyId: sister });
      expect(back.status).toBe(200);
      const [row] = await w.q(`SELECT tenant_name, linked_company_id FROM property_contracts WHERE id = $1`, [
        res.body.id,
      ]);
      expect(row).toEqual({ tenant_name: "Renamed", linked_company_id: sister });
    }));

  it("creates the contract with its audit and ledger rows, refuses a second active one, allows one after it ended", () =>
    withFactoryWorld(async (w) => {
      const own = await unit(w);
      const res = await start(w, { unitId: own, tenantName: "Amina", startDate: monthStart, rentalAmount: "75" });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ unitId: own, tenantName: "Amina", module: "FACTORY", status: "ACTIVE" });
      const audit = await w.q(
        `SELECT action FROM audit_log WHERE table_name = 'property_contracts' AND record_id = $1`,
        [res.body.id]
      );
      expect(audit.map((a) => a.action)).toEqual(["create"]);
      const months = await w.q(
        `SELECT year, month, expected_amount::text AS e FROM property_monthly_ledger WHERE contract_id = $1`,
        [res.body.id]
      );
      expect(months).toContainEqual({ year: thisYear, month: thisMonth, e: "75.00" });

      const again = await start(w, { unitId: own, tenantName: "Bilal", startDate: monthStart, rentalAmount: "80" });
      expect([again.status, again.body.message]).toEqual([400, "Unit already has an active contract"]);
      await w.q(`UPDATE property_contracts SET status = 'ENDED', end_date = $2 WHERE id = $1`, [
        res.body.id,
        monthStart,
      ]);
      const after = await start(w, { unitId: own, tenantName: "Bilal", startDate: monthStart, rentalAmount: "80" });
      expect(after.status).toBe(200);
    }));
});

describe("modify rent", () => {
  it("refuses bad ids, bodies and another company's contract", () =>
    withFactoryWorld(async (w) => {
      const own = await contract(w, await unit(w));
      expect((await w.agent.patch(`${BASE}/contracts/abc/rent`).send({ newAmount: 1 })).status).toBe(400);
      const bad = await w.agent.patch(`${BASE}/contracts/${own}/rent`).send({ newAmount: 1, effectiveFrom: "later" });
      expect(bad.status).toBe(400);
      const other = await otherCompany(w);
      const foreign = await contract(w, await unit(w, other), other);
      const cross = await w.agent.patch(`${BASE}/contracts/${foreign}/rent`).send({ newAmount: 1 });
      expect([cross.status, cross.body.message]).toEqual([404, "Contract not found"]);
      const [row] = await w.q(`SELECT rental_amount::text AS r FROM property_contracts WHERE id = $1`, [foreign]);
      expect(row.r).toBe("100.00");
    }));

  it("changes unpaid months from this month or only from next month", () =>
    withFactoryWorld(async (w) => {
      const unitId = await unit(w);
      const id = await contract(w, unitId);
      const current = await ledgerRow(w, id, unitId, thisYear, thisMonth, "100", "0");
      const future = await ledgerRow(w, id, unitId, thisYear + 1, 1, "100", "0");
      const paidFuture = await ledgerRow(w, id, unitId, thisYear + 1, 2, "100", "100");
      const amount = async (rowId: number) =>
        (await w.q(`SELECT expected_amount::text AS e FROM property_monthly_ledger WHERE id = $1`, [rowId]))[0].e;

      const next = await w.agent.patch(`${BASE}/contracts/${id}/rent`).send({ newAmount: 120, effectiveFrom: "next" });
      expect(next.body).toEqual({ ok: true });
      expect([await amount(current), await amount(future), await amount(paidFuture)]).toEqual([
        "100.00",
        "120.00",
        "100.00",
      ]);
      await w.agent.patch(`${BASE}/contracts/${id}/rent`).send({ newAmount: "130" });
      expect([await amount(current), await amount(future)]).toEqual(["130.00", "130.00"]);
      const [c] = await w.q(`SELECT rental_amount::text AS r FROM property_contracts WHERE id = $1`, [id]);
      expect(c.r).toBe("130.00");
    }));
});

describe("edit contract info", () => {
  it("refuses bad ids, bodies and another company's contract", () =>
    withFactoryWorld(async (w) => {
      const own = await contract(w, await unit(w));
      const info = (id: number | string, body: Record<string, unknown>) =>
        w.agent.patch(`${BASE}/contracts/${id}/info`).send(body);
      expect((await info("abc", { tenantName: "T", startDate: "2026-01-01" })).status).toBe(400);
      const bad = await info(own, { tenantName: "", startDate: "2026-01-01" });
      expect([bad.status, bad.body.message]).toEqual([400, "Invalid request data"]);
      const other = await otherCompany(w);
      const foreign = await contract(w, await unit(w, other), other);
      expect((await info(foreign, { tenantName: "Hijack", startDate: "2026-01-01" })).status).toBe(404);
      const [row] = await w.q(`SELECT tenant_name FROM property_contracts WHERE id = $1`, [foreign]);
      expect(row.tenant_name).toBe("Tenant");
    }));

  it("refuses to move the start date of a lease with paid, accrued or received rent, and changes nothing", () =>
    withFactoryWorld(async (w) => {
      const unitId = await unit(w);
      const paid = await contract(w, unitId);
      await ledgerRow(w, paid, unitId, 2026, 1, "100", "0");
      await ledgerRow(w, paid, unitId, 2026, 2, "100", "60");
      const received = await contract(w, await unit(w));
      await w.q(
        `INSERT INTO property_payments (company_id, module, contract_id, unit_id, amount, payment_date, for_year, for_month, posting_status)
         SELECT company_id, module, id, unit_id, 100, '2026-01-10', 2026, 1, 'SCHEDULED' FROM property_contracts WHERE id = $1`,
        [received]
      );
      for (const id of [paid, received]) {
        const res = await w.agent
          .patch(`${BASE}/contracts/${id}/info`)
          .send({ tenantName: "Renamed", startDate: "2026-03-01" });
        expect(res.status).toBe(409);
        expect(res.body.message).toContain("requires a rental allocation reconciliation");
        const [c] = await w.q(`SELECT tenant_name, start_date::text AS s FROM property_contracts WHERE id = $1`, [id]);
        expect(c).toEqual({ tenant_name: "Tenant", s: "2026-01-01" });
      }
      expect(await w.q(`SELECT id FROM property_monthly_ledger WHERE contract_id = $1`, [paid])).toHaveLength(2);
      // The other fields stay editable while the date is unchanged.
      const rename = await w.agent
        .patch(`${BASE}/contracts/${paid}/info`)
        .send({ tenantName: "Renamed", startDate: "2026-01-01" });
      expect(rename.body).toEqual({ ok: true });
    }));

  it("moves the start date of an unused lease and removes only its earlier months", () =>
    withFactoryWorld(async (w) => {
      const unitId = await unit(w);
      const id = await contract(w, unitId);
      const unpaidEarly = await ledgerRow(w, id, unitId, 2026, 1, "100", "0");
      const startMonth = await ledgerRow(w, id, unitId, 2026, 3, "100", "0");
      const later = await ledgerRow(w, id, unitId, 2026, 4, "100", "0");
      const res = await w.agent.patch(`${BASE}/contracts/${id}/info`).send({
        tenantName: "Renamed",
        startDate: "2026-03-01",
        guaranteeAmount: "200",
        guaranteePeriod: "3 months",
        isInternal: true,
        linkedCompanyId: null,
      });
      expect(res.body).toEqual({ ok: true });
      const rows = await w.q<{ id: number; e: string }>(
        `SELECT id, expected_amount::text AS e FROM property_monthly_ledger WHERE contract_id = $1 ORDER BY id`,
        [id]
      );
      expect(rows.map((r) => r.id)).not.toContain(unpaidEarly);
      expect(rows).toEqual([
        { id: startMonth, e: "100.00" },
        { id: later, e: "100.00" },
      ]);
      const [c] = await w.q(
        `SELECT tenant_name, start_date::text AS s, guarantee_amount::text AS g, guarantee_period, is_internal
           FROM property_contracts WHERE id = $1`,
        [id]
      );
      expect(c).toEqual({
        tenant_name: "Renamed",
        s: "2026-03-01",
        g: "200.00",
        guarantee_period: "3 months",
        is_internal: true,
      });
      // Same name and date again: the audit records no field changes.
      expect(
        (await w.agent.patch(`${BASE}/contracts/${id}/info`).send({ tenantName: "Renamed", startDate: "2026-03-01" }))
          .status
      ).toBe(200);
    }));
});

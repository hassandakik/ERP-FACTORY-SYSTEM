/**
 * PATCH /api/factory/containers/:id (server/routes/factory/containers/update.ts):
 * supplier and commission-recipient changes, the import daybook re-sync and
 * the error responses, against one rolled-back factory company per test.
 *
 * Pinned: changing the purchase supplier moves the commission to the
 * supplier's parent (or clears it), and a supplier or recipient of another
 * company is refused with 400 and nothing written; a recipient with commission
 * owed gets a "Commission Payable" ledger, one without gets none; a renamed
 * container's daybook entry shows the new description, falling back to parity
 * FX when the stored rate is zero; a missing recorded FX rate is a 409 and a
 * duplicate container number is a 400 that names the violated constraint.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

let seq = 0;

const supplier = (w: FactoryWorld, opts: { parentId?: number; companyId?: number } = {}) =>
  w.one(`INSERT INTO factory_suppliers (company_id, name, parent_id) VALUES ($1, $2, $3) RETURNING id`, [
    opts.companyId ?? w.companyId,
    `${w.tag} Supplier ${++seq}`,
    opts.parentId ?? null,
  ]);

async function container(
  w: FactoryWorld,
  opts: { supplierId?: number | null; commissionAmount?: string; fx?: string; rate?: string | null } = {}
) {
  return w.one(
    `INSERT INTO factory_containers (company_id, container_number, supplier_id, currency_code, fx_rate_to_usd,
       fx_rate_confirmed, fx_rate_source, rate_per_kg, status, arrival_date, commission_amount)
     VALUES ($1, $2, $3, 'USD', $4, true, 'manual', $5, 'PENDING', '2026-06-08', $6) RETURNING id`,
    [
      w.companyId,
      `${w.tag}-C${++seq}`,
      opts.supplierId === undefined ? await supplier(w) : opts.supplierId,
      opts.fx ?? "1",
      opts.rate === undefined ? "2" : opts.rate,
      opts.commissionAmount ?? "0",
    ]
  );
}

const row = async (w: FactoryWorld, id: number) =>
  (
    await w.q(
      `SELECT container_number, supplier_id, commission_supplier_id, commission_account_id, currency_code
         FROM factory_containers WHERE id = $1`,
      [id]
    )
  )[0];

const otherCompany = (w: FactoryWorld) =>
  w.one(
    `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'factory', 'USD') RETURNING id`,
    [`${w.tag}O`.slice(0, 18)]
  );

const patch = (w: FactoryWorld, id: number, body: Record<string, unknown>) =>
  w.agent.patch(`/api/factory/containers/${id}`).send(body);

describe("factory container update: suppliers and commission recipient", () => {
  it("refuses a supplier or commission recipient of another company and writes nothing", () =>
    withFactoryWorld(async (w) => {
      const foreign = await supplier(w, { companyId: await otherCompany(w) });
      const id = await container(w);
      const before = await row(w, id);
      const bySupplier = await patch(w, id, { supplierId: foreign });
      expect(bySupplier.status).toBe(400);
      expect(bySupplier.body.message).toBe("Purchase supplier must belong to this company.");
      const byRecipient = await patch(w, id, { commissionSupplierId: foreign });
      expect(byRecipient.status).toBe(400);
      expect(byRecipient.body.message).toBe("Commission recipient must belong to this company.");
      expect(await row(w, id)).toEqual(before);
    }));

  it("moves the commission to the new supplier's parent and opens its payable ledger", () =>
    withFactoryWorld(async (w) => {
      const parent = await supplier(w);
      const child = await supplier(w, { parentId: parent });
      const id = await container(w, { commissionAmount: "50" });
      const res = await patch(w, id, { supplierId: child });
      expect(res.status).toBe(200);
      const updated = await row(w, id);
      expect(updated).toMatchObject({ supplier_id: child, commission_supplier_id: parent });
      const [ledger] = await w.q(`SELECT code, name, account_type FROM ledger_accounts WHERE id = $1`, [
        updated.commission_account_id,
      ]);
      expect(ledger.code).toBe(`COMM_SUP_${parent}`);
      expect(ledger.name).toMatch(/^Commission Payable - /);
    }));

  it("clears the commission recipient for a supplier with no parent or no supplier", () =>
    withFactoryWorld(async (w) => {
      const parent = await supplier(w);
      const id = await container(w, { supplierId: await supplier(w, { parentId: parent }) });
      expect((await patch(w, id, { commissionSupplierId: parent })).status).toBe(200);
      // No commission is owed, so naming a recipient opens no payable ledger.
      expect(await row(w, id)).toMatchObject({ commission_supplier_id: parent, commission_account_id: null });

      expect((await patch(w, id, { supplierId: await supplier(w) })).status).toBe(200);
      expect(await row(w, id)).toMatchObject({ commission_supplier_id: null, commission_account_id: null });
      expect((await patch(w, id, { supplierId: "" })).status).toBe(200);
      expect(await row(w, id)).toMatchObject({ supplier_id: null, commission_supplier_id: null });
    }));
});

describe("factory container update: daybook sync and errors", () => {
  it("re-describes the import daybook entry, at parity when the stored FX rate is zero", () =>
    withFactoryWorld(async (w) => {
      const id = await container(w, { supplierId: null, fx: "0", rate: "2" });
      await w.q(`UPDATE factory_containers SET total_kg = 10 WHERE id = $1`, [id]);
      await w.q(
        `INSERT INTO factory_daybook_entries (company_id, tx_date, tx_type, description, reference_id, amount_currency,
           amount_usd)
         VALUES ($1, '2026-06-08', 'CONTAINER_IMPORT', 'old', $2, 0, 0)`,
        [w.companyId, id]
      );
      const res = await patch(w, id, { containerNumber: `${w.tag}-RENAMED` });
      expect(res.status).toBe(200);
      const [entry] = await w.q(
        `SELECT description, amount_currency::numeric AS cur, amount_usd::numeric AS usd FROM factory_daybook_entries
          WHERE reference_id = $1 AND company_id = $2`,
        [id, w.companyId]
      );
      // No supplier name and the 10 kg x 2 USD amount carried at parity.
      expect(entry.description).toBe(`${w.tag}-RENAMED · 10 kg · 2 USD/kg`);
      expect([Number(entry.cur), Number(entry.usd)]).toEqual([20, 20]);
    }));

  it("keeps the amount and drops the rate part when the container has no rate", () =>
    withFactoryWorld(async (w) => {
      const id = await container(w, { rate: null });
      await w.q(
        `INSERT INTO factory_daybook_entries (company_id, tx_date, tx_type, description, reference_id, amount_currency,
           amount_usd)
         VALUES ($1, '2026-06-08', 'CONTAINER_IMPORT', 'old', $2, 7, 7)`,
        [w.companyId, id]
      );
      expect((await patch(w, id, { containerNumber: `${w.tag}-NORATE` })).status).toBe(200);
      const [entry] = await w.q(
        `SELECT description, amount_usd::numeric AS usd FROM factory_daybook_entries WHERE reference_id = $1`,
        [id]
      );
      expect(entry.description).toMatch(new RegExp(`^${w.tag}-NORATE · ${w.tag} Supplier \\d+$`));
      expect(Number(entry.usd)).toBe(7);
    }));

  it("answers 409 when a new currency has no recorded factory FX rate, and writes nothing", () =>
    withFactoryWorld(async (w) => {
      const id = await container(w);
      const res = await patch(w, id, { currencyCode: "ZAR", fxRateSource: "auto" });
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ code: "FACTORY_FX_RATE_REQUIRED", currency: "ZAR" });
      expect((await row(w, id)).currency_code).toBe("USD");
    }));

  it("reports a duplicate container number with its constraint", () =>
    withFactoryWorld(async (w) => {
      const first = await container(w);
      const second = await container(w);
      const taken = (await row(w, first)).container_number;
      const res = await patch(w, second, { containerNumber: taken });
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/\(constraint: idx_factory_containers_company_number\)$/);
      expect((await row(w, second)).container_number).not.toBe(taken);
    }));
});

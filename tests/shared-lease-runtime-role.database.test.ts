/**
 * A lease shared with a tenant company, while the database session runs as
 * erp_app, the restricted runtime role: the tenant company's rent run and rent
 * payments write the landlord's monthly rows, and nobody else can.
 */
import { describe, expect, it } from "vitest";

import { postDueRentalForCompany } from "../server/services/rental/dueRentalPosting";
import { seedHadiUnlinkWorld } from "./helpers/hadiUnlinkWorld";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { withRolledBackPool } from "./helpers/routedPoolClient";

const scopeTo = (w: FactoryWorld, companyId: number) =>
  w.q(
    `SELECT set_config('app.company_scope_maintenance', 'off', true), set_config('app.authorized_company_ids', '', true),
            set_config('app.current_company_id', $1, true)`,
    [String(companyId)]
  );

/** A warehouse of a landlord company, let to the world's own company from January at 100 a month. */
async function sharedLease(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const landlord = await insert("companies", { code: `${w.tag}L`, name: `${w.tag} landlord` });
  const stranger = await insert("companies", { code: `${w.tag}S`, name: `${w.tag} stranger` });
  const cash = await insert("ledger_accounts", {
    company_id: w.companyId,
    code: `${w.tag}CASH`,
    name: "Rent cash",
    account_type: "Cash",
  });
  const owned = { company_id: landlord, module: "PROPERTIES" };
  const unit = await insert("property_units", {
    ...owned,
    unit_number: `${w.tag}W1`,
    unit_type: "WAREHOUSE",
    location_group: "Main",
  });
  const contract = await insert("property_contracts", {
    ...owned,
    unit_id: unit,
    tenant_name: "Tenant company",
    start_date: "2026-01-01",
    rental_amount: 100,
    linked_company_id: w.companyId,
  });
  return { landlord, stranger, cash, unit, contract };
}

describe("a lease shared with a tenant company, as the restricted runtime role", () => {
  it("adds the months that became due and books their expense in the tenant's rent run", () =>
    withRolledBackPool(async (client) => {
      const world = await seedHadiUnlinkWorld(client);
      const [, open] = world.contracts;
      // The month is not recorded yet and its rent was never booked.
      await world.q("DELETE FROM property_monthly_ledger WHERE id = $1", [open.monthId]);
      await world.q("UPDATE vouchers SET deleted_at = now() WHERE id = $1", [open.accrualId]);
      await world.q("SET LOCAL ROLE erp_app");
      const run = await postDueRentalForCompany(1, "ERP", { trigger: "scheduler" });
      await world.q("RESET ROLE");
      expect(run.accrued).toBe(1);
      const months = await world.q(
        `SELECT m.company_id, m.module, m.unit_id, m.expected_amount, v.company_id AS booked_by
           FROM property_monthly_ledger m JOIN vouchers v ON v.id = m.accrual_voucher_id WHERE m.contract_id = $1`,
        [open.contractId]
      );
      expect(months).toEqual([
        { company_id: 13, module: "PROPERTIES", unit_id: open.unitId, expected_amount: "100.00", booked_by: 1 },
      ]);
    }));

  it("takes and reverses a payment of the tenant company", () =>
    withFactoryWorld(
      async (w) => {
        const lease = await sharedLease(w);
        const months = async () => {
          await w.q("RESET ROLE");
          const rows = await w.q(
            "SELECT company_id, module, month, paid_amount FROM property_monthly_ledger WHERE contract_id = $1 ORDER BY month",
            [lease.contract]
          );
          await w.q("SET LOCAL ROLE erp_app");
          return rows;
        };
        const month = (number: number, paid: string) => ({
          company_id: lease.landlord,
          module: "PROPERTIES",
          month: number,
          paid_amount: paid,
        });
        await w.q("SET LOCAL ROLE erp_app");
        const paid = await w.agent.post("/api/erp/rental/payments").send({
          contractId: lease.contract,
          cashAccountId: lease.cash,
          amount: "150.00",
          paymentDate: "2026-02-10",
          currency: "USD",
          clientRequestId: `${w.tag}-pay`,
        });
        expect(paid.status, paid.text).toBe(200);
        expect(await months()).toEqual([month(1, "100.00"), month(2, "50.00")]);
        const removed = await w.agent.delete(`/api/erp/rental/payments/${paid.body.id}`);
        expect(removed.status, removed.text).toBe(200);
        expect(await months()).toEqual([month(1, "0.00"), month(2, "0.00")]);
      },
      { companyType: "erp" }
    ));

  it("refuses a month of another company or lease, a removal, and a company the lease does not name", () =>
    withFactoryWorld(
      async (w) => {
        const lease = await sharedLease(w);
        const addMonth = (companyId: number, month: number) =>
          w.q(
            `INSERT INTO property_monthly_ledger (company_id, module, contract_id, unit_id, year, month)
             VALUES ($1, 'PROPERTIES', $2, $3, 2026, $4) RETURNING month`,
            [companyId, lease.contract, lease.unit, month]
          );
        /** The write must be refused; the savepoint keeps the test's transaction usable. */
        const refused = async (write: () => Promise<unknown>, why = /row-level security/) => {
          await w.q("SAVEPOINT refused_write");
          await expect(write()).rejects.toThrow(why);
          await w.q("ROLLBACK TO SAVEPOINT refused_write");
        };
        await w.q("SET LOCAL ROLE erp_app");

        await scopeTo(w, w.companyId);
        expect(await addMonth(lease.landlord, 1)).toEqual([{ month: 1 }]);
        await refused(() => addMonth(lease.stranger, 2));
        // Its own company would pass the general company policy, so a trigger guards the owner and the lease.
        const own = await rowInserter(w.one)("property_contracts", {
          company_id: w.companyId,
          module: "ERP",
          unit_id: lease.unit,
          tenant_name: "Own tenant",
          start_date: "2026-01-01",
          rental_amount: 100,
        });
        for (const [companyId, contractId] of [
          [lease.stranger, lease.contract],
          [w.companyId, lease.contract],
          [w.companyId, own],
        ]) {
          const move = () =>
            w.q("UPDATE property_monthly_ledger SET company_id = $1, contract_id = $2 WHERE contract_id = $3", [
              companyId,
              contractId,
              lease.contract,
            ]);
          await refused(move, /Only the company that owns a rent month/);
        }
        const remove = () =>
          w.q("DELETE FROM property_monthly_ledger WHERE contract_id = $1 RETURNING id", [lease.contract]);
        expect(await remove()).toEqual([]);

        await scopeTo(w, lease.stranger);
        await refused(() => addMonth(lease.landlord, 3));
        const touched = await w.q(
          "UPDATE property_monthly_ledger SET notes = 'x' WHERE contract_id = $1 RETURNING id",
          [lease.contract]
        );
        expect(touched).toEqual([]);
      },
      { companyType: "erp" }
    ));
});

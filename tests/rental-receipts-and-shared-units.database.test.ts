/** Rent received for non-shop units on a chosen day, the due list's refusals, shared units and the HADI unlink evidence. */
import { describe, expect, it } from "vitest";
import { postDueScheduledRentalPayments } from "../server/services/rental/rentalDueScheduledPaymentService";
import { getHadiRentalUnlinkPreview } from "../server/services/rental/hadiRentalUnlinkPreview";
import { rowInserter } from "./helpers/insertRow";
import { seedHadiUnlinkWorld } from "./helpers/hadiUnlinkWorld";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function rentalWorld(w: FactoryWorld, module: "ERP" | "PROPERTIES" | "FACTORY") {
  const insert = rowInserter(w.one);
  const cash = await insert("ledger_accounts", {
    company_id: w.companyId,
    code: `${w.tag}-CASH`,
    name: "Rent cash",
    account_type: "Cash",
  });
  const lease = async (over: Record<string, unknown> = {}, unitOver: Record<string, unknown> = {}) => {
    const unit = await insert("property_units", {
      company_id: w.companyId,
      module,
      unit_number: `${w.tag}-${Math.random()}`,
      unit_type: "WAREHOUSE",
      location_group: "Main",
      ...unitOver,
    });
    const contract = await insert("property_contracts", {
      company_id: w.companyId,
      module,
      unit_id: unit,
      tenant_name: "Tenant",
      start_date: "2026-01-01",
      rental_amount: 100,
      ...over,
    });
    return { unit, contract };
  };
  const schedule = async (group: string, home: { unit: number; contract: number }, months: number[], over = {}) => {
    const rows: number[] = [];
    for (const month of months) {
      const row = await insert("property_monthly_ledger", {
        company_id: w.companyId,
        module,
        contract_id: home.contract,
        unit_id: home.unit,
        year: 2026,
        month,
        expected_amount: 100,
      });
      rows.push(row);
      await insert("property_payments", {
        company_id: w.companyId,
        module,
        contract_id: home.contract,
        unit_id: home.unit,
        ledger_row_id: row,
        cash_account_id: cash,
        amount: 100,
        payment_date: "2026-03-10",
        for_year: 2026,
        for_month: month,
        payment_group_id: group,
        posting_status: "SCHEDULED",
        ...over,
      });
    }
    return rows;
  };
  const journal = (group: string) =>
    w.q(
      `SELECT DISTINCT v.voucher_type AS type, v.voucher_date::text AS day, a.name, e.debit_amount::float8 AS debit,
              e.credit_amount::float8 AS credit
         FROM property_payments p JOIN vouchers v ON v.id=p.voucher_id
         JOIN voucher_entries e ON e.voucher_id=v.id JOIN ledger_accounts a ON a.id=e.ledger_account_id
        WHERE p.company_id=$1 AND p.payment_group_id=$2 ORDER BY debit DESC, a.name DESC`,
      [w.companyId, group]
    );
  return { insert, cash, lease, schedule, journal };
}

const line = (name: string, debit: number, credit: number) => ({
  type: "Receipt",
  day: "2026-03-10",
  name,
  debit,
  credit,
});

describe("rent due on a chosen day", () => {
  it("takes rent of the current month as income and rent of later months as deferred", async () => {
    await withFactoryWorld(
      async (w) => {
        const { lease, schedule, journal } = await rentalWorld(w, "ERP");
        const rows = await schedule(`${w.tag}-MIX`, await lease(), [3, 4, 5]);
        const later = await schedule(`${w.tag}-LATER`, await lease(), [6]);
        expect(await postDueScheduledRentalPayments(w.companyId, "ERP", "2026-03-09")).toBe(0);
        expect(await postDueScheduledRentalPayments(w.companyId, "ERP", "2026-03-31")).toBe(2);
        expect(await journal(`${w.tag}-MIX`)).toEqual([
          line("Rent cash", 300, 0),
          line("Rental Income", 0, 100),
          line("Deferred Rent Revenue", 0, 200),
        ]);
        expect(await journal(`${w.tag}-LATER`)).toEqual([
          line("Rent cash", 100, 0),
          line("Deferred Rent Revenue", 0, 100),
        ]);
        const flags = await w.q(
          `SELECT id, used_prepaid_account AS prepaid, paid_amount::float8 AS paid FROM property_monthly_ledger
            WHERE company_id=$1 ORDER BY id`,
          [w.companyId]
        );
        expect(flags).toEqual([
          { id: rows[0], prepaid: false, paid: 100 },
          { id: rows[1], prepaid: true, paid: 100 },
          { id: rows[2], prepaid: true, paid: 100 },
          { id: later[0], prepaid: true, paid: 100 },
        ]);
        expect(await postDueScheduledRentalPayments(w.companyId, "ERP", "2026-03-31")).toBe(0);
      },
      { companyType: "erp" }
    );
  });

  it("posts what it can and reports missing rates, missing cash accounts, foreign leases and closed periods", async () => {
    await withFactoryWorld(
      async (w) => {
        const { insert, cash, lease, schedule } = await rentalWorld(w, "PROPERTIES");
        const other = await insert("companies", { code: `${w.tag}O`, name: `${w.tag} other` });
        await schedule(`${w.tag}-RATE`, await lease(), [3], { currency: "ZMW" });
        await schedule(`${w.tag}-CASH`, await lease(), [3], { cash_account_id: null });
        await schedule(`${w.tag}-ELSE`, await lease({ company_id: other }), [3]);
        await schedule(`${w.tag}-GOOD`, await lease(), [3]);
        const run = () => w.agent.post("/api/properties/rental/payments/post-scheduled").send({});
        const first = await run();
        expect(first.status, first.text).toBe(200);
        expect(first.body).toMatchObject({ posted: 1, failed: 3, skipped: [] });
        const [voucher] = await w.q<{ voucher_id: number }>(
          "SELECT voucher_id FROM property_payments WHERE payment_group_id=$1",
          [`${w.tag}-GOOD`]
        );
        await insert("fiscal_period_closures", {
          company_id: w.companyId,
          period_start_date: "2026-01-01",
          period_end_date: "2026-04-30",
          closed_by_user_id: w.userId,
          closing_voucher_id: voucher.voucher_id,
          retained_earnings_account_id: cash,
          total_income: 0,
          total_expense: 0,
          net_income: 0,
        });
        const second = await run();
        expect(second.body).toMatchObject({ posted: 0, failed: 0 });
        expect(second.body.skipped).toHaveLength(3);
        expect(second.body.skipped).toContainEqual({
          paymentGroupId: `${w.tag}-RATE`,
          paymentDate: "2026-03-10",
          reason: "PERIOD_CLOSED",
          closedThrough: "2026-04-30",
        });
      },
      { companyType: "properties" }
    );
  });
});

describe("units shown to another company or module", () => {
  it("opens an internal Factory shop and a linked lease, and nothing else", async () => {
    await withFactoryWorld(
      async (w) => {
        const factory = await rentalWorld(w, "FACTORY");
        const shop = await factory.lease({ is_internal: true }, { unit_type: "SHOP" });
        const outside = await factory.lease({}, { unit_type: "SHOP" });
        const owner = await factory.insert("companies", { code: `${w.tag}L`, name: `${w.tag} landlord` });
        const linked = await factory.lease(
          { company_id: owner, linked_company_id: w.companyId },
          { company_id: owner }
        );
        const open = (unit: number) => w.agent.get(`/api/properties/rental/units/${unit}/detail`);
        const shown = await open(shop.unit);
        expect(shown.status, shown.text).toBe(200);
        expect(shown.body.unit).toMatchObject({ id: shop.unit, module: "FACTORY" });
        const lease = await open(linked.unit);
        expect(lease.status, lease.text).toBe(200);
        expect(lease.body.unit).toMatchObject({ id: linked.unit, companyId: owner });
        for (const unit of [outside.unit, 2147483000]) {
          expect(await open(unit)).toMatchObject({ status: 404, body: { message: "Unit not found" } });
        }
      },
      { companyType: "properties" }
    );
  });
});

describe("evidence before the HADI leases are separated", () => {
  it("lists balances, payments and duplicate units without changing anything", async () => {
    await withRolledBackPool(async (client) => {
      const world = await seedHadiUnlinkWorld(client);
      const [paid, open] = world.contracts;
      await world.q(
        `INSERT INTO property_units (company_id, module, unit_number, unit_type, location_group)
         VALUES (1, 'ERP', $1, 'WAREHOUSE', 'Main')`,
        [open.unitNumber]
      );
      const evidence = await getHadiRentalUnlinkPreview(1, world.asOf);
      expect(evidence).toMatchObject({ asOf: world.asOf, mode: "READ_ONLY_PREFLIGHT", canApply: false });
      const of = (id: number) => evidence.contracts.find((row) => row.sourceContractId === id);
      const settled = of(paid.contractId);
      expect(settled).toMatchObject({ outstandingAsOf: "0.00", creditAsOf: "0.00", missingVoucherPaymentIds: [] });
      expect(settled?.ownerPaid).toBe(settled?.statementPaid);
      expect(settled?.payments.map((row) => row.id)).toEqual([world.paymentId]);
      const due = of(open.contractId);
      expect(due).toMatchObject({ statementPaid: "0.00", outstandingAsOf: settled?.statementPaid, payments: [] });
      expect(due?.duplicateUnitIds).toHaveLength(1);
      expect(due?.monthlyRows).toMatchObject([{ id: open.monthId, accrualVoucherId: open.accrualId }]);
      await expect(getHadiRentalUnlinkPreview(13, world.asOf)).rejects.toThrow("HADI_LINKED_RENT_WRONG_COMPANY");
      await expect(getHadiRentalUnlinkPreview(1, "2026-02-31")).rejects.toThrow("HADI_LINKED_RENT_INVALID_AS_OF_DATE");
    });
  });
});

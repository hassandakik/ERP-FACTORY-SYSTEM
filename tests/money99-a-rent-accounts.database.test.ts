/** The accounts rent is posted to, and a linked rental that was unlinked before its planned payment came due. */
import { describe, expect, it } from "vitest";

import { db } from "../server/db";
import { findOrCreateLedgerAccount } from "../server/services/rental/shared/rentalLedgerAccounts";
import { postScheduledGroup } from "../server/services/rental/rentalPaymentPostingServicePostScheduledGroup";
import { rowInserter } from "./helpers/insertRow";
import { asStoredEvidence, ledgerOf } from "./helpers/money99aVoucher";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const PROPERTIES = 13;
const SHOPS = 1;

async function fixedCompanies(w: FactoryWorld) {
  for (const [id, type] of [
    [PROPERTIES, "properties"],
    [SHOPS, "erp"],
  ])
    await asStoredEvidence(w, () =>
      w.q(
        `INSERT INTO companies (id, code, name, company_type, base_currency)
         VALUES ($1, $2::varchar, $2::text, $3, 'USD') ON CONFLICT (id) DO NOTHING`,
        [id, `${w.tag}${id}`, type]
      )
    );
}

describe("the control account of tenant deposits", () => {
  const deposit = (companyId: number, contractId?: number) =>
    db.transaction((tx) =>
      findOrCreateLedgerAccount(tx, companyId, "Tenant Deposits", "Liability", "TENANT-DEP", undefined, contractId)
    );

  it("is found by its code after a rename, and never guessed or retyped", async () => {
    await withFactoryWorld(
      async (w) => {
        const only = await ledgerOf(w, "TENANT-DEP-1", "Liability", { name: "Guarantees held" });
        expect(await deposit(w.companyId)).toBe(only);
        await w.q("UPDATE ledger_accounts SET active = false WHERE id = $1", [only]);
        await expect(deposit(w.companyId)).rejects.toThrow("RENTAL_CONTROL_ACCOUNT_INVALID");
        await w.q("UPDATE ledger_accounts SET active = true, account_type = 'Asset' WHERE id = $1", [only]);
        await expect(deposit(w.companyId)).rejects.toThrow("is inactive or not a Liability");
        await ledgerOf(w, "TENANT-DEP-2", "Liability", { name: "Other guarantees" });
        await expect(deposit(w.companyId)).rejects.toThrow("More than one live rental control account matches");
        expect(await w.q("SELECT account_type AS type, name FROM ledger_accounts WHERE id = $1", [only])).toEqual([
          { type: "Asset", name: "Guarantees held" },
        ]);
      },
      { companyType: "erp" }
    );
  });

  it("is not used for the two old guarantees that were paid out, not received", async () => {
    await withFactoryWorld(
      async (w) => {
        await fixedCompanies(w);
        for (const [contract, voucher] of [
          [60, 23701],
          [61, 23700],
        ]) {
          await asStoredEvidence(w, async () => {
            await w.q(
              `INSERT INTO vouchers (id, company_id, voucher_number, voucher_type, voucher_date, total_amount, optional)
               VALUES ($1, 13, $2, 'Payment', '2025-01-01', 500, false)`,
              [voucher, `${w.tag}${voucher}`]
            );
            await w.q(
              `INSERT INTO voucher_entries (company_id, voucher_id, ledger_account_id, debit_amount, credit_amount)
               VALUES (13, $1, 4935, 500, 0)`,
              [voucher]
            );
          });
          await expect(deposit(PROPERTIES, contract)).rejects.toThrow(
            `Historical guarantee voucher #${voucher} is an outgoing deposit, not a tenant receipt`
          );
        }
      },
      { companyType: "properties" }
    );
  });
});

describe("planned rent of a shop leased from the properties company", () => {
  it("is not paid any more once the rental was unlinked", async () => {
    await withFactoryWorld(
      async (w) => {
        await fixedCompanies(w);
        const insert = rowInserter(w.one);
        const contract = 2;
        const unit = await asStoredEvidence(w, () =>
          insert("property_units", {
            company_id: PROPERTIES,
            module: "PROPERTIES",
            unit_number: `${w.tag}U`,
            unit_type: "SHOP",
            location_group: "Main",
          })
        );
        await asStoredEvidence(w, () =>
          insert("property_contracts", {
            id: contract,
            company_id: PROPERTIES,
            module: "PROPERTIES",
            unit_id: unit,
            tenant_name: "Shop",
            start_date: "2026-01-01",
            rental_amount: 100,
            status: "ACTIVE",
            linked_company_id: SHOPS,
          })
        );
        await asStoredEvidence(w, () =>
          insert("property_payments", {
            company_id: SHOPS,
            module: "ERP",
            contract_id: contract,
            unit_id: unit,
            payment_group_id: `${w.tag}G`,
            amount: 100,
            payment_date: "2026-03-10",
            for_year: 2026,
            for_month: 3,
            posting_status: "SCHEDULED",
          })
        );
        const post = () =>
          postScheduledGroup(
            ...([SHOPS, PROPERTIES, "ERP"] as const),
            {
              id: contract,
              companyId: PROPERTIES,
              unitId: unit,
              rentalAmount: "100",
              currency: "USD",
              startDate: "2026-01-01",
            },
            ...([null, `${w.tag}G`, "2026-03-10", "2026-03-31", null, "USD", "1", null] as const),
            ...(["Rent Expense - Shops", "Rental Income", true] as const)
          );
        const booked = () => w.q("SELECT id FROM vouchers WHERE company_id IN (1, 13)");
        const before = await booked();
        const linked = await post().catch((error: unknown) => String(error));
        expect(linked).not.toContain("unlinked");
        await w.q("UPDATE property_contracts SET linked_company_id = NULL WHERE id = $1", [contract]);
        await expect(post()).rejects.toMatchObject({
          status: 409,
          message: "This rental has been unlinked. Refresh the Shops page.",
        });
        expect(await booked()).toEqual(before);
        expect(
          await w.q("SELECT posting_status AS status FROM property_payments WHERE payment_group_id = $1", [`${w.tag}G`])
        ).toEqual([{ status: "SCHEDULED" }]);
      },
      { companyType: "properties" }
    );
  });
});

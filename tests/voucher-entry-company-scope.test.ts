/**
 * Voucher entries carry their own DB-managed company key, so company-scope RLS
 * and the hot-path balance reads filter voucher_entries directly instead of
 * joining every line to its voucher. The schema manifest records the column,
 * its triggers and the policy; the trigger sets the key from the parent
 * voucher whatever a writer sends, and a voucher cannot move away from the
 * accounts its entries post to, which is what the startup schema
 * gate (runTenantIsolationProbes, tests/company-scope-rls-wiring.test.ts)
 * checks on live data.
 */
import { describe, expect, it } from "vitest";
import { columnDefinition, hasTrigger, manifestEntry } from "./helpers/schemaManifest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { COMPANY_SCOPE_POLICY } from "../server/schema/companyScopePolicy.mjs";

describe("voucher-entry company scope", () => {
  it("is a NOT NULL entry column with sync triggers and a policy on the entry's own key", () => {
    expect(columnDefinition("voucher_entries", "company_id")).toMatchObject({ type: "integer", notNull: true });
    expect(hasTrigger("voucher_entries", "voucher_entries_sync_company_id")).toBe(true);
    expect(hasTrigger("vouchers", "vouchers_sync_entry_company_id")).toBe(true);
    const policy = manifestEntry("policy", "public.voucher_entries.voucher_entries_company_scope_policy")?.def;
    expect(policy).toMatchObject({ using: COMPANY_SCOPE_POLICY });
    expect(JSON.stringify(policy)).not.toContain("voucher_entries.voucher_id");
  });

  it("takes the parent voucher's company on insert and refuses moving a voucher away from its accounts", () =>
    withFactoryWorld(async (w) => {
      const other = await w.one(
        `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'erp', 'USD')
         RETURNING id`,
        [`${w.tag}O`]
      );
      const voucher = await w.one(
        `INSERT INTO vouchers (company_id, voucher_type, voucher_number, voucher_date, total_amount)
         VALUES ($1, 'Journal', $2, '2026-03-01', 5) RETURNING id`,
        [w.companyId, `${w.tag}-SCOPE`]
      );
      const ledger = await w.one(
        `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2::varchar, $2::text, 'Asset')
         RETURNING id`,
        [w.companyId, `${w.tag}L`]
      );
      // A writer that sends another company's key (or none) is corrected.
      await w.q(
        `INSERT INTO voucher_entries (company_id, voucher_id, ledger_account_id, debit_amount, credit_amount)
         VALUES ($1, $2, $3, 5, 0)`,
        [other, voucher, ledger]
      );
      await w.q(
        `INSERT INTO voucher_entries (voucher_id, ledger_account_id, debit_amount, credit_amount) VALUES ($1, $2, 0, 5)`,
        [voucher, ledger]
      );
      const companies = async () =>
        (await w.q(`SELECT DISTINCT company_id FROM voucher_entries WHERE voucher_id = $1`, [voucher])).map((row) =>
          Number(row.company_id)
        );
      expect(await companies()).toEqual([w.companyId]);

      // Moving the voucher would carry its entries along, onto an account the
      // other company does not own, so the move is refused outright.
      await expect(w.q(`UPDATE vouchers SET company_id = $1 WHERE id = $2`, [other, voucher])).rejects.toThrow(
        /LEDGER_ACCOUNT_COMPANY_MISMATCH/
      );
    }));
});

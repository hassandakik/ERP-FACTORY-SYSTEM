import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function feature(w: FactoryWorld, role: string, key: string, enabled: boolean) {
  await w.q(
    `INSERT INTO role_feature_permissions (company_id, role, feature_key, enabled)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (company_id, role, feature_key) DO UPDATE SET enabled=EXCLUDED.enabled`,
    [w.companyId, role, key, enabled]
  );
}

describe("exact offline Account and POS Daybook projections", () => {
  it("returns bounded genuine voucher history behind the Vouchers screen permission", () =>
    withFactoryWorld(async (w) => {
      await w.q(
        `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, optional, location_id, location_name, currency, description)
         VALUES ($1, $2, 'Journal', '2026-12-11', '25', false, $3, 'Office', 'USD', 'PRIVATE NARRATION')`,
        [w.companyId, `${w.tag}VH`, w.locationId]
      );
      const path = "/api/offline-reports/voucher-history";
      const response = await w.agent.get(path).query({ startDate: "2026-12-11", endDate: "2026-12-11" });
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        basisVersion: "offline-voucher-history-v1",
        companyId: w.companyId,
        complete: true,
        scope: { startDate: "2026-12-11", endDate: "2026-12-11" },
      });
      expect(
        response.body.rows.find((row: { voucherNumber: string }) => row.voucherNumber === `${w.tag}VH`)
      ).toMatchObject({ voucherType: "Journal", totalAmount: "25.00", locationName: "Office" });
      expect(JSON.stringify(response.body)).not.toMatch(/PRIVATE NARRATION|description|entries|customer/i);
      expect((await w.agent.get(path).query({ startDate: "2026-12-11", endDate: "2026-12-11", page: 1 })).status).toBe(
        400
      );
      expect((await w.agent.get(path).query({ startDate: "2026-01-01", endDate: "2026-12-11" })).status).toBe(400);

      await feature(w, "Normal User", "mod_accounting", true);
      await feature(w, "Normal User", "page_vouchers", false);
      const restricted = await w.agentFor("Normal User");
      expect((await restricted.get(path).query({ startDate: "2026-12-11", endDate: "2026-12-11" })).status).toBe(403);
      await feature(w, "Normal User", "page_vouchers", true);
      expect((await restricted.get(path).query({ startDate: "2026-12-11", endDate: "2026-12-11" })).status).toBe(200);
      expect(
        (await (await w.agentFor("POS")).get(path).query({ startDate: "2026-12-11", endDate: "2026-12-11" })).status
      ).toBe(403);
    }));

  it("returns minimized complete balance views only behind their existing screen permissions", () =>
    withFactoryWorld(async (w) => {
      await w.q(
        `INSERT INTO ledger_accounts (company_id, code, name, account_type, opening_balance, opening_balance_side)
         VALUES ($1, $2, 'Prepared account', 'Cash', '12', 'Dr')`,
        [w.companyId, `${w.tag}BAL`]
      );
      await w.q(
        `INSERT INTO customers (company_id, code, legal_name, opening_balance, opening_balance_side)
         VALUES ($1, $2, 'Prepared customer', '5', 'Dr')`,
        [w.companyId, `${w.tag}C`]
      );
      await w.q(
        `INSERT INTO suppliers (company_id, code, legal_name, email, opening_balance, opening_balance_side)
         VALUES ($1, $2, 'Prepared supplier', '', '7', 'Cr')`,
        [w.companyId, `${w.tag}S`]
      );

      const accounts = await w.agent.get("/api/offline-reports/account-balances");
      expect(accounts.status).toBe(200);
      expect(accounts.body).toMatchObject({
        basisVersion: "offline-account-balances-book-v1",
        companyId: w.companyId,
        complete: true,
      });
      expect(accounts.body.rows.find((row: { name: string }) => row.name === "Prepared account")).toMatchObject({
        balance: "12.00",
        balanceSide: "Dr",
      });
      expect(JSON.stringify(accounts.body)).not.toMatch(/openingBalance|phone|email|voucher/i);

      const customers = await w.agent.get("/api/offline-reports/customer-balances");
      expect(customers.status).toBe(200);
      expect(customers.body).toMatchObject({
        basisVersion: "offline-customer-balances-v1",
        companyId: w.companyId,
        complete: true,
      });
      expect(
        customers.body.rows.find((row: { legalName: string }) => row.legalName === "Prepared customer")
      ).toMatchObject({ balance: 5, balanceSide: "Dr", balanceBasis: "ledger" });

      const suppliers = await w.agent.get("/api/offline-reports/supplier-balances");
      expect(suppliers.status).toBe(200);
      expect(suppliers.body).toMatchObject({
        basisVersion: "offline-supplier-balances-v1",
        companyId: w.companyId,
        complete: true,
      });
      expect(
        suppliers.body.rows.find((row: { legalName: string }) => row.legalName === "Prepared supplier")
      ).toMatchObject({ balance: 7, balanceSide: "Cr" });
      expect((await w.agent.get("/api/offline-reports/account-balances").query({ endDate: "2026-12-14" })).status).toBe(
        400
      );

      await feature(w, "Normal User", "mod_accounting", true);
      await feature(w, "Normal User", "mod_erp", true);
      await feature(w, "Normal User", "page_accounts", false);
      await feature(w, "Normal User", "page_customers", false);
      await feature(w, "Normal User", "page_suppliers", false);
      const restricted = await w.agentFor("Normal User");
      expect((await restricted.get("/api/offline-reports/account-balances")).status).toBe(403);
      expect((await restricted.get("/api/offline-reports/customer-balances")).status).toBe(403);
      expect((await restricted.get("/api/offline-reports/supplier-balances")).status).toBe(403);
      await feature(w, "Normal User", "page_accounts", true);
      await feature(w, "Normal User", "page_customers", true);
      await feature(w, "Normal User", "page_suppliers", true);
      expect((await restricted.get("/api/offline-reports/account-balances")).status).toBe(200);
      expect((await restricted.get("/api/offline-reports/customer-balances")).status).toBe(200);
      expect((await restricted.get("/api/offline-reports/supplier-balances")).status).toBe(200);
      expect((await (await w.agentFor("POS")).get("/api/offline-reports/customer-balances")).status).toBe(403);
    }));

  it("returns only aggregate Account summaries and enforces Accounts permissions and company ownership", () =>
    withFactoryWorld(async (w) => {
      const accountId = await w.one(
        `INSERT INTO ledger_accounts (company_id, code, name, account_type, opening_balance, opening_balance_side)
         VALUES ($1, $2, 'Prepared cash', 'Cash', '10', 'Dr') RETURNING id`,
        [w.companyId, `${w.tag}A`]
      );
      const voucherId = await w.one(
        `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, optional)
         VALUES ($1, $2, 'Journal', '2026-12-11', '3', false) RETURNING id`,
        [w.companyId, `${w.tag}V`]
      );
      await w.q(
        `INSERT INTO voucher_entries (voucher_id, ledger_account_id, debit_amount, credit_amount, base_debit_amount, base_credit_amount, narration)
         VALUES ($1, $2, '0', '3', '0', '3', 'PRIVATE NARRATION')`,
        [voucherId, accountId]
      );

      const monthly = `/api/offline-reports/ledger-monthly-summary/${accountId}`;
      const monthlyResponse = await w.agent.get(monthly).query({ startDate: "2026-01-01", endDate: "2026-12-31" });
      expect(monthlyResponse.status).toBe(200);
      expect(monthlyResponse.body).toMatchObject({
        basisVersion: "offline-ledger-monthly-v1",
        companyId: w.companyId,
        complete: true,
        scope: { accountId, startDate: "2026-01-01", endDate: "2026-12-31" },
        data: { account: { id: accountId, code: `${w.tag}A`, name: "Prepared cash" } },
      });
      expect(monthlyResponse.body.data.months).toHaveLength(12);
      expect(JSON.stringify(monthlyResponse.body)).not.toMatch(/PRIVATE NARRATION|vouchers|voucherNumber/i);
      expect((await w.agent.get(monthly).query({ startDate: "2026-01-01", endDate: "2026-11-30" })).status).toBe(400);

      const period = `/api/offline-reports/ledger-period-summary/${accountId}/2026/12`;
      const periodResponse = await w.agent.get(period).query({ startDate: "2026-12-01", endDate: "2026-12-31" });
      expect(periodResponse.status).toBe(200);
      expect(periodResponse.body.data).toMatchObject({
        companyId: w.companyId,
        year: 2026,
        month: 12,
        totals: { debit: 0, credit: 3 },
      });
      expect(periodResponse.body.data).not.toHaveProperty("vouchers");
      expect((await w.agent.get(period).query({ startDate: "2026-12-02", endDate: "2026-12-31" })).status).toBe(400);
      expect(
        (
          await w.agent
            .get(`/api/offline-reports/ledger-monthly-summary/${accountId + 999}`)
            .query({ startDate: "2026-01-01", endDate: "2026-12-31" })
        ).status
      ).toBe(404);

      await feature(w, "Normal User", "mod_accounting", true);
      await feature(w, "Normal User", "page_accounts", false);
      const denied = await w.agentFor("Normal User");
      expect((await denied.get(monthly).query({ startDate: "2026-01-01", endDate: "2026-12-31" })).status).toBe(403);
      await feature(w, "Normal User", "page_accounts", true);
      expect((await denied.get(monthly).query({ startDate: "2026-01-01", endDate: "2026-12-31" })).status).toBe(200);
      expect(
        (await (await w.agentFor("POS")).get(monthly).query({ startDate: "2026-01-01", endDate: "2026-12-31" })).status
      ).toBe(403);
    }));

  it("binds POS Daybook to one authorized location and day and stores only display fields", () =>
    withFactoryWorld(async (w) => {
      await w.q(
        `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, optional, location_id, location_name, currency)
         VALUES ($1, $2, 'Sales', '2026-12-11', '25', false, $3, 'Prepared till', 'USD'),
                ($1, $4, 'Purchase', '2026-12-11', '73519.46', false, $3, 'Prepared till', 'USD')`,
        [w.companyId, `${w.tag}S`, w.locationId, `${w.tag}P`]
      );
      const otherLocation = await w.one(
        `INSERT INTO locations (company_id, code, name) VALUES ($1, $2, 'Other till') RETURNING id`,
        [w.companyId, `${w.tag}O`]
      );
      const path = "/api/offline-reports/pos-daybook";
      const admin = await w.agent.get(path).query({ date: "2026-12-11", locationId: w.locationId });
      expect(admin.status).toBe(200);
      expect(admin.body).toMatchObject({
        basisVersion: "offline-pos-daybook-v1",
        companyId: w.companyId,
        complete: true,
        scope: { date: "2026-12-11", locationId: w.locationId },
      });
      expect(admin.body.rows).toEqual([
        expect.objectContaining({
          voucherType: "Sales",
          voucherDate: "2026-12-11",
          totalAmount: "25.00",
          locationId: w.locationId,
          locationName: "Yard",
        }),
      ]);
      expect(JSON.stringify(admin.body)).not.toMatch(/voucherNumber|description|customer|cost|profit|73519\.46/i);
      expect((await w.agent.get(path).query({ date: "2026-02-30", locationId: w.locationId })).status).toBe(400);
      expect((await w.agent.get(path).query({ date: "2026-12-11", locationId: w.locationId, page: 1 })).status).toBe(
        400
      );

      await feature(w, "Normal User", "mod_pos", true);
      await feature(w, "Normal User", "page_pos_daybook", false);
      const normal = await w.agentFor("Normal User");
      await w.q(`UPDATE user_company_roles SET assigned_location_id=$1 WHERE company_id=$2 AND role='Normal User'`, [
        w.locationId,
        w.companyId,
      ]);
      expect((await normal.get(path).query({ date: "2026-12-11", locationId: w.locationId })).status).toBe(403);
      await feature(w, "Normal User", "page_pos_daybook", true);
      expect((await normal.get(path).query({ date: "2026-12-11", locationId: w.locationId })).status).toBe(200);
      expect((await normal.get(path).query({ date: "2026-12-11", locationId: otherLocation })).status).toBe(403);

      const pos = await w.agentFor("POS");
      await w.q(`UPDATE user_company_roles SET assigned_location_id=$1 WHERE company_id=$2 AND role='POS'`, [
        w.locationId,
        w.companyId,
      ]);
      expect((await pos.get(path).query({ date: "2026-12-11", locationId: w.locationId })).status).toBe(200);
      expect((await pos.get(path).query({ date: "2026-12-11", locationId: otherLocation })).status).toBe(403);
    }));
});

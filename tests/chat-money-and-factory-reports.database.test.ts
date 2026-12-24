/** What the assistant answers about balances, income, assets, rent and the factory. */
import { describe, expect, it } from "vitest";
import { askReport } from "./helpers/chatReport";
import { rowInserter } from "./helpers/insertRow";
import { withReportWorld } from "./helpers/reportCaseWorld";

describe("money questions", () => {
  it("splits what is owed by age", () =>
    withReportWorld(async (w) => {
      const [{ days }] = await w.q<{ days: string[] }>(
        "SELECT ARRAY(SELECT (CURRENT_DATE-n)::text FROM unnest(ARRAY[5,45,75,200]) n) AS days"
      );
      const buyer = await w.ledger("Buyer", "Customer", { opening: 50 });
      const seller = await w.ledger("Seller", "Liability", { opening: 50, side: "Cr" });
      const advance = await w.ledger("Prepaid seller", "Accounts Payable", { opening: 900, side: "Dr" });
      const refunded = await w.ledger("Refunded buyer", "Customer", { opening: 900, side: "Cr" });
      for (const [index, day] of days.entries()) {
        const voucher = await w.voucher("Journal", day);
        await w.entry(voucher, buyer, 100 * (index + 1), 0);
        await w.entry(voucher, seller, 0, 10 * (index + 1) + 100);
        await w.entry(voucher, advance, 0, 1);
        await w.entry(voucher, refunded, 1, 0);
      }
      const owed = await askReport(w.companyId, "customer_aging");
      expect(owed.rows).toEqual([
        ["Buyer", "1050.00", "100.00", "200.00", "300.00", "400.00"],
        ["TOTAL", "1050.00", "100.00", "200.00", "300.00", "400.00"],
      ]);
      const owing = await askReport(w.companyId, "supplier_aging");
      expect(owing.rows).toEqual([
        ["Seller", "550.00", "110.00", "120.00", "130.00", "140.00"],
        ["TOTAL", "550.00", "110.00", "120.00", "130.00", "140.00"],
      ]);
    }));

  it("lists bank balances without deleted or optional entries", () =>
    withReportWorld(async (w) => {
      const insert = rowInserter(w.one);
      const none = await askReport(w.companyId, "bank_account_list");
      expect(none.result).toMatchObject({ noData: true });
      const bank = async (code: string, opening: number, side: string) => {
        const ledger = await w.ledger(`${code} ledger`, "Bank");
        await insert("bank_accounts", {
          company_id: w.companyId,
          code,
          name: `${code} account`,
          bank_name: "Bank",
          account_number: `N-${code}`,
          opening_balance: opening,
          opening_balance_side: side,
          linked_ledger_id: ledger,
        });
        return ledger;
      };
      const main = await bank("A", 100, "Dr");
      await bank("B", 500, "Cr");
      await w.entry(await w.voucher("Receipt", "2026-02-01"), main, 70, 0);
      await w.entry(await w.voucher("Receipt", "2026-02-02", { optional: true }), main, 1000, 0);
      const deleted = await w.voucher("Receipt", "2026-02-03");
      await w.entry(deleted, main, 2000, 0);
      await w.q("UPDATE vouchers SET deleted_at=now() WHERE id=$1", [deleted]);
      const list = await askReport(w.companyId, "bank_account_list");
      expect(list.rows).toEqual([
        ["A", "A account", "Bank", "N-A", "170.00 Dr"],
        ["B", "B account", "Bank", "N-B", "500.00 Cr"],
        ["", "TOTAL BALANCE", "", "", "330.00 Cr"],
      ]);
      expect(list.stats).toEqual({ "Bank Accounts": "2", "Net Balance": "330.00 Cr" });
    }));

  it("shows the movements of a cash account and income by account", () =>
    withReportWorld(async (w) => {
      const cash = await w.ledger("Main till", "Cash");
      const income = await w.ledger("Scrap sales", "Indirect Income");
      const voucher = await w.voucher("Receipt", "2026-02-01", { description: "Scrap sold", total: 80 });
      await w.entry(voucher, cash, 80, 0);
      await w.entry(voucher, income, 0, 80);
      await w.entry(await w.voucher("Payment", "2026-02-02", { total: 30 }), cash, 0, 30);
      const till = await askReport(w.companyId, "bank_transactions", { entityName: "till" });
      expect(till.rows).toEqual([
        ["2026-02-02", "Payment", "", "—", "30.00"],
        ["2026-02-01", "Receipt", "Scrap sold", "80.00", "—"],
      ]);
      const unknown = await askReport(w.companyId, "bank_transactions", { locationName: "Moon" });
      expect(unknown.result.summary).toBe('No account found matching "Moon".');
      const nothing = await askReport(await w.otherCompany(), "bank_transactions");
      expect(nothing.result.summary).toBe("Please specify an account name.");
      const earned = await askReport(w.companyId, "income_breakdown");
      expect(earned.rows).toEqual([
        ["Scrap sales", "Indirect Income", "80.00"],
        ["TOTAL", "", "80.00"],
      ]);

      const history = await askReport(w.companyId, "customer_payment_history");
      expect(history.stats).toEqual({ "Total Receipts": "80.00", "Total Payments": "30.00" });
      const named = await askReport(w.companyId, "customer_payment_history", { entityName: "scrap" });
      expect(named.rows).toEqual([["2026-02-01", expect.any(String), "Receipt", "Scrap sold", "80.00", "USD"]]);
      expect((await askReport(w.companyId, "voucher_type_summary")).rows).toEqual([
        [expect.any(String), "1", expect.any(String), expect.any(String), expect.any(String)],
        [expect.any(String), "1", expect.any(String), expect.any(String), expect.any(String)],
        ["TOTAL", "2", "110.00", "", ""],
      ]);
    }));

  it("compares this month with last month", () =>
    withReportWorld(async (w) => {
      const income = await w.ledger("Sales", "Income");
      const expense = await w.ledger("Wages", "Expense");
      const book = async (day: string, earned: number, spent: number) => {
        const voucher = await w.voucher("Journal", day);
        await w.entry(voucher, income, 0, earned);
        await w.entry(voucher, expense, spent, 0);
      };
      await book("2026-06-10", 300, 90);
      expect((await askReport(w.companyId, "monthly_comparison")).rows[0]).toEqual([
        "Revenue",
        "0.00",
        "300.00",
        "+100%",
      ]);
      await book("2026-05-10", 200, 100);
      expect((await askReport(w.companyId, "monthly_comparison")).rows).toEqual([
        ["Revenue", "200.00", "300.00", "+50.0%"],
        ["Expenses", "100.00", "90.00", "-10.0%"],
        ["Net Profit", "100.00", "210.00", "+110.0%"],
      ]);
    }));

  it("lists assets, transfers between companies, rent and the audit trail", () =>
    withReportWorld(async (w) => {
      const insert = rowInserter(w.one);
      const asset = (code: string, over: Record<string, unknown>) =>
        insert("fixed_assets", {
          company_id: w.companyId,
          code,
          name: `${code} asset`,
          category: "Vehicles",
          purchase_date: "2026-01-02",
          purchase_amount: 1000,
          ...over,
        });
      await asset("T1", { useful_life: 5 });
      await asset("P1", { category: "Presses", active: false });
      const assets = await askReport(w.companyId, "fixed_assets_summary");
      expect(assets.stats).toEqual({ "Total Assets": "2", "Total Purchase Value": "2000.00" });
      const trucks = await askReport(w.companyId, "fixed_assets_summary", { entityName: "vehicle" });
      expect(trucks.rows).toEqual([["T1", "T1 asset", "Vehicles", "2026-01-02", "1000.00", "None", "5 yr", "Active"]]);

      const other = await w.otherCompany();
      await insert("inter_company_transfers", {
        from_company_id: w.companyId,
        to_company_id: other,
        from_ledger_account_id: await w.ledger("Due", "Asset"),
        to_ledger_account_id: await w.ledger("Due", "Liability", { companyId: other }),
        transfer_date: "2026-03-03",
        transfer_type: "Payment",
        amount: 75,
      });
      const moved = await askReport(w.companyId, "intercompany_transfers");
      expect(moved.rows).toEqual([["2026-03-03", "Payment", w.tag, expect.stringContaining(w.tag), "75.00", ""]]);

      const unit = (number: string) =>
        insert("property_units", {
          company_id: w.companyId,
          unit_number: number,
          unit_type: "SHOP",
          location_group: "Main",
        });
      const rented = await unit("S1");
      await unit("S2");
      const contract = await insert("property_contracts", {
        company_id: w.companyId,
        unit_id: rented,
        tenant_name: "Tenant",
        start_date: "2026-01-01",
        rental_amount: 100,
      });
      await insert("property_monthly_ledger", {
        company_id: w.companyId,
        unit_id: rented,
        contract_id: contract,
        year: 2026,
        month: 6,
        expected_amount: 100,
        paid_amount: 40,
      });
      const rent = await askReport(w.companyId, "rental_summary");
      expect(rent.rows).toEqual([
        ["S1", "SHOP", "Main", "Tenant", "100.00", "40.00", "60.00", "OUTSTANDING"],
        ["S2", "SHOP", "Main", "VACANT", "0.00", "0.00", "0.00", "OK"],
      ]);
      expect(rent.stats).toMatchObject({ Occupied: "1", Vacant: "1", Outstanding: "60.00" });

      await w.q(
        `INSERT INTO audit_log(company_id,user_id,username,action,table_name,record_identifier,created_at)
         VALUES($1,$2,'sam','delete','bales','REF-1','2026-04-01'),($1,$2,'sam','update','orders',NULL,'2026-04-02')`,
        [w.companyId, w.userId]
      );
      const trail = await askReport(w.companyId, "audit_trail", { entityName: "bales" });
      expect(trail.stats).toEqual({ "Total Events": "1", Deletes: "1" });
      expect(trail.rows[0].slice(1)).toEqual(["sam", "delete", "bales", "REF-1"]);
      expect((await askReport(w.companyId, "audit_trail")).rows.some((row) => row[3] === "orders")).toBe(true);
    }));
});

describe("factory questions", () => {
  it("answers about waste, daily output, wages and shop sales", () =>
    withReportWorld(async (w) => {
      const insert = rowInserter(w.one);
      const own = { company_id: w.companyId };
      const clean = await askReport(w.companyId, "factory_waste_analysis");
      expect(clean.stats).toMatchObject({ "By Type": "—" });
      await insert("factory_waste_entries", {
        ...own,
        date: "2026-02-01",
        kg_waste: 5,
        waste_type: "Dust",
        reason: "Cleaning",
      });
      await insert("factory_waste_entries", { ...own, date: "2026-02-02", kg_waste: 9 });
      const waste = await askReport(w.companyId, "factory_waste_analysis");
      expect(waste.stats).toEqual({
        "Total Waste Entries": "2",
        "Total Waste Kg": "14.000",
        "By Type": "Unknown: 9.000 kg | Dust: 5.000 kg",
      });
      expect(waste.rows[0]).toEqual(["2026-02-02", "Unknown", "9.000", "—"]);

      expect((await askReport(w.companyId, "factory_kpi")).stats).toMatchObject({ "Avg Efficiency": "—" });
      await insert("factory_daily_kpi_snapshots", {
        ...own,
        date: "2026-02-01",
        total_kg_in: 200,
        total_kg_pressed: 150,
        total_bales_produced: 3,
        total_waste_kg: 5,
      });
      await insert("factory_daily_kpi_snapshots", { ...own, date: "2026-02-02", total_bales_produced: null });
      expect((await askReport(w.companyId, "factory_kpi")).rows).toEqual([
        ["2026-02-02", "0.000", "0.000", "0", "0.000", "—"],
        ["2026-02-01", "200.000", "150.000", "3", "5.000", "75.0%"],
        ["TOTAL", "200.000", "150.000", "3", "5.000", "75.0%"],
      ]);

      const worker = await insert("factory_workers", { ...own, full_name: "Ana" });
      await insert("factory_payrolls", {
        ...own,
        worker_id: worker,
        period_start: "2026-03-01",
        period_end: "2026-03-31",
        base_salary: 100,
        bale_earnings: 20,
        deductions: 15,
        net_salary: 105,
        present_days: 22,
      });
      const wages = await askReport(w.companyId, "payroll_summary");
      expect(wages.rows).toEqual([
        ["Ana", "2026-03-01 → 2026-03-31", "DRAFT", "100.00", "20.00", "15.00", "105.00", "22.0/0.0"],
      ]);
      expect(wages.stats).toMatchObject({ "Net Payroll": "105.00", Deductions: "15.00" });

      const sale = await insert("factory_pos_sales", {
        ...own,
        sale_number: "P1",
        tx_date: "2026-03-05",
        total_amount: 30,
      });
      await insert("factory_pos_sale_items", {
        ...own,
        sale_id: sale,
        product_name: "Rags",
        quantity: 3,
        total_amount: 30,
      });
      const shop = await askReport(w.companyId, "pos_sales_summary", { entityName: "rag" });
      expect(shop.rows).toEqual([["Rags", "—", expect.stringMatching(/^3/), "30.00", "USD", "1"]]);
      expect(shop.stats).toEqual({ "Total Transactions": "1", "Grand Total Revenue": "30.00" });
    }));
});

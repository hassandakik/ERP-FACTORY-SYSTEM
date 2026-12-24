import { describe, expect, it } from "vitest";
import {
  createBankAccount,
  createFixedAsset,
  deleteBankAccount,
  getAllBankAccounts,
  getAllFixedAssets,
  getBankAccountByCode,
  getFixedAssetByCode,
  updateBankAccount,
} from "../server/storage/accounting/bank-fixed-assets";
import { createLedgerAccount, getOrCreateLedgerAccount } from "../server/storage/accounting/ledger-accounts";
import {
  bulkCreateProductionBales,
  createProductionBale,
  getAllProductionBales,
  updateProductionBaleFromScan,
} from "../server/storage/factory/production";
import { createEmployee, deleteEmployee, getEmployeesWithBalances } from "../server/storage/getAllEmployees";
import { deleteSalaryAdvance, getAllSalaryAdvances } from "../server/storage/salaryAdvances";
import { deleteSupplier, updateSupplier } from "../server/storage/suppliers";
import { insertEmployeeSchema, insertLedgerAccountSchema, insertProductionBaleSchema } from "../shared/schema";
import { rowInserter } from "./helpers/insertRow";
import { withReportWorld } from "./helpers/reportCaseWorld";

describe("bank accounts and fixed assets", () => {
  it("keeps codes unique per company and refuses to delete an account with entries", () =>
    withReportWorld(async (w) => {
      const { companyId } = w;
      const other = await w.otherCompany();
      const bank = (code: string, company = companyId) =>
        createBankAccount({
          companyId: company,
          code: `${w.tag}${code}`,
          name: `Bank ${code}`,
          bankName: "First Bank",
          accountNumber: "001",
        });
      const [a, b] = [await bank("A"), await bank("B")];
      const foreign = await bank("C", other);
      expect((await getBankAccountByCode(`${w.tag}B`))?.id).toBe(b.id);

      expect((await updateBankAccount(a.id, { code: `${w.tag}D`, name: "Main" }, companyId)).name).toBe("Main");
      expect((await updateBankAccount(a.id, { code: `${w.tag}D` }, companyId)).code).toBe(`${w.tag}D`);
      await expect(updateBankAccount(a.id, { code: `${w.tag}B` }, companyId)).rejects.toThrow(
        "Bank account code already exists in this company"
      );
      await expect(updateBankAccount(foreign.id, { name: "x" }, companyId)).rejects.toThrow("Bank account not found");
      await expect(deleteBankAccount(foreign.id, companyId)).rejects.toThrow("Bank account not found");

      const voucher = await w.voucher("Payment", "2026-03-01");
      await rowInserter(w.one)("voucher_entries", { voucher_id: voucher, bank_account_id: b.id, credit_amount: 5 });
      await expect(deleteBankAccount(b.id, companyId)).rejects.toThrow(
        "Cannot delete bank account: 1 voucher entries exist"
      );
      await deleteBankAccount(a.id, companyId);
      expect((await getAllBankAccounts(companyId)).map((row) => row.id)).toEqual([b.id]);
    }));

  it("lists the company's fixed assets by code", () =>
    withReportWorld(async (w) => {
      const asset = (code: string) =>
        createFixedAsset({
          companyId: w.companyId,
          code: `${w.tag}${code}`,
          name: code,
          category: "Machines",
          depreciationMethod: "None",
          purchaseAmount: "100.00",
          purchaseDate: "2026-01-01",
        });
      await asset("Z");
      await asset("Y");
      expect((await getAllFixedAssets(w.companyId)).map((row) => row.name)).toEqual(["Y", "Z"]);
      expect((await getFixedAssetByCode(`${w.tag}Z`))?.name).toBe("Z");
    }));
});

describe("ledger accounts", () => {
  it("creates an account once and brings a deleted one back", () =>
    withReportWorld(async (w) => {
      const account = insertLedgerAccountSchema.parse({
        companyId: w.companyId,
        code: "FUEL",
        name: "Fuel",
        accountType: "Expense",
      });
      const created = await getOrCreateLedgerAccount({ ...account, code: "FUEL" });
      expect(created).toMatchObject({ code: "FUEL", openingBalanceSide: "Dr", active: true, subType: null });
      expect((await getOrCreateLedgerAccount({ ...account, code: "FUEL", name: "Other" })).id).toBe(created.id);
      await w.q("UPDATE ledger_accounts SET deleted_at = now(), active = false WHERE id = $1", [created.id]);
      expect(await getOrCreateLedgerAccount({ ...account, code: "FUEL" })).toMatchObject({
        id: created.id,
        active: true,
        deletedAt: null,
      });
      expect((await getOrCreateLedgerAccount({ ...account, code: "", name: "No code" })).code).toMatch(/^LA-\d+$/);
      expect((await createLedgerAccount({ ...account, code: "", name: "Also none" })).code).toMatch(/^LA-\d+$/);
    }));
});

describe("employees", () => {
  it("records a positive opening as owed to the employee and a negative one as an advance", () =>
    withReportWorld(async (w) => {
      const person = (code: string, openingBalance: string) =>
        createEmployee({
          ...insertEmployeeSchema.parse({
            companyId: w.companyId,
            firstName: code,
            lastName: "K",
            joinDate: "2026-01-01",
            employeeType: "Employee",
            openingBalance,
          }),
          code: `${w.tag}${code}`,
        });
      const owed = await person("A", "25.5");
      const advance = await person("B", "-10");
      expect([owed.currentBalance, advance.currentBalance]).toEqual(["25.50", "-10.00"]);
      const sides = await w.q(
        "SELECT opening_balance::text AS amount, opening_balance_side AS side FROM employees WHERE company_id = $1 ORDER BY code",
        [w.companyId]
      );
      expect(sides).toEqual([
        { amount: "25.50", side: "Cr" },
        { amount: "10.00", side: "Dr" },
      ]);
      const listed = await getEmployeesWithBalances(w.companyId);
      expect(listed.map((row) => [row.firstName, row.calculatedBalance])).toEqual([
        ["A", "25.50"],
        ["B", "-10.00"],
      ]);
    }));

  it("deletes an employee only without advances, entries or an unconfirmed balance", () =>
    withReportWorld(async (w) => {
      const insert = rowInserter(w.one);
      const person = (code: string, balance = 0) =>
        insert("employees", {
          company_id: w.companyId,
          code: `${w.tag}${code}`,
          first_name: code,
          last_name: "K",
          join_date: "2026-01-01",
          current_balance: balance,
        });
      const account = (code: string, opening: number, side: string | null = "Dr") =>
        insert("ledger_accounts", {
          company_id: w.companyId,
          code: `${w.tag}${code}`,
          name: code,
          account_type: "Employee",
          opening_balance: opening,
          opening_balance_side: side,
        });
      expect(await deleteEmployee(0)).toEqual({ success: false, message: "Employee not found" });

      const advanced = await person("A");
      const advance = await insert("salary_advances", {
        company_id: w.companyId,
        employee_id: advanced,
        advance_date: "2026-02-01",
        amount: 5,
        remaining_balance: 5,
      });
      expect((await deleteEmployee(advanced)).message).toContain("salary advances");
      expect(await getAllSalaryAdvances(w.companyId)).toEqual([
        expect.objectContaining({ employeeName: "A K", employeeCode: `${w.tag}A`, amount: "5.00" }),
      ]);
      await deleteSalaryAdvance(advance);
      await deleteSalaryAdvance(advance);
      expect(await deleteEmployee(advanced)).toEqual({ success: true });

      const booked = await person("B");
      await w.entry(await w.voucher("Journal", "2026-02-01"), await account("B", 0), 5, 0);
      expect((await deleteEmployee(booked)).message).toContain("transaction history");

      const owing = await person("C", 0.01);
      await account("C", 7, "Cr");
      const refused = await deleteEmployee(owing);
      expect(refused).toMatchObject({ success: false, employeeBalance: 0.01, ledgerBalance: -7 });
      await w.q("UPDATE ledger_accounts SET opening_balance = 0 WHERE code = $1", [`${w.tag}C`]);
      expect((await deleteEmployee(owing)).message).toContain("Admin confirmation required");
      expect(await deleteEmployee(owing, true)).toEqual({ success: true });
      const [left] = await w.q("SELECT active, deleted_at IS NOT NULL AS gone FROM ledger_accounts WHERE code = $1", [
        `${w.tag}C`,
      ]);
      expect(left).toEqual({ active: false, gone: true });

      const advanceHolder = await person("D");
      await account("D", 7, null);
      expect((await deleteEmployee(advanceHolder)).ledgerBalance).toBe(7);
    }));
});

describe("suppliers", () => {
  it("changes a supplier only within its company", () =>
    withReportWorld(async (w) => {
      const supplier = await rowInserter(w.one)("suppliers", {
        company_id: w.companyId,
        code: w.tag,
        legal_name: "Euro Textiles",
        email: `${w.tag}@example.test`,
      });
      const other = await w.otherCompany();
      await expect(updateSupplier(supplier, { legalName: "X" }, other)).rejects.toThrow("Supplier not found");
      await expect(deleteSupplier(supplier, other)).rejects.toThrow("Supplier not found");
      expect((await updateSupplier(supplier, { legalName: "Euro Rags" }, w.companyId)).legalName).toBe("Euro Rags");
      expect((await updateSupplier(supplier, { legalName: "Euro" })).legalName).toBe("Euro");
      await deleteSupplier(supplier);
      expect(await w.q("SELECT active FROM suppliers WHERE id = $1", [supplier])).toEqual([{ active: false }]);
    }));
});

describe("production bales", () => {
  it("prices a scanned bale from its batch and filters the list", () =>
    withReportWorld(async (w) => {
      const { companyId } = w;
      const batch = await rowInserter(w.one)("mix_batches", {
        company_id: companyId,
        batch_code: w.tag,
        total_weight_kg: 100,
        total_cost: 150,
        cost_per_kg: 1.5,
      });
      const bale = (code: string, over: object = {}) =>
        insertProductionBaleSchema.parse({
          companyId,
          baleCode: `${w.tag}${code}`,
          barcodeValue: `${w.tag}${code}`,
          weightKg: "40",
          costPerKg: "0",
          totalCost: "0",
          ...over,
        });
      await createProductionBale(bale("1", { mixBatchId: batch, pressedAt: "2026-03-01T10:00:00.000Z" }));
      expect(await bulkCreateProductionBales([])).toEqual([]);
      await bulkCreateProductionBales([bale("2")]);
      const scan = { weightKg: "40.333", category: "Men", grade: "A" };
      expect(await updateProductionBaleFromScan(`${w.tag}1`, companyId, scan)).toMatchObject({
        costPerKg: "1.50",
        totalCost: "60.50",
      });
      expect(await updateProductionBaleFromScan(`${w.tag}2`, companyId, { ...scan, grade: "B" })).toMatchObject({
        totalCost: "0.00",
      });
      await expect(updateProductionBaleFromScan("none", companyId, scan)).rejects.toThrow(
        "Bale with barcode none not found"
      );
      const codes = async (filters?: Parameters<typeof getAllProductionBales>[1]) =>
        (await getAllProductionBales(companyId, filters)).map((row) => row.bale.baleCode.slice(-1)).sort();
      expect(await codes()).toEqual(["1", "2"]);
      expect(await codes({ mixBatchId: batch })).toEqual(["1"]);
      expect(await codes({ grade: "B" })).toEqual(["2"]);
      expect(await codes({ category: "Women" })).toEqual([]);
    }));
});

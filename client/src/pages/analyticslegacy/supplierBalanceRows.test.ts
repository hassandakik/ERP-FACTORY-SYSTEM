import { describe, expect, it } from "vitest";
import {
  erpSupplierBalanceRows,
  factorySupplierBalanceRows,
  supplierBalanceTotal,
  withoutZeroBalances,
} from "./supplierBalanceRows";

describe("Analytics supplier balances", () => {
  it("uses the signed supplier ledger balances for ERP and Properties", () => {
    const rows = erpSupplierBalanceRows([
      { id: 2, legalName: "Zed", balance: "-12.25" },
      { id: 1, legalName: "Alpha", balance: 100.5 },
    ]);
    expect(rows.map((row) => row.name)).toEqual(["Alpha", "Zed"]);
    expect(supplierBalanceTotal(rows)).toBe(88.25);
  });

  it("counts each Factory supplier's own ledger only, not its statement pool or linked exposure", () => {
    const broker = { id: 1, name: "Broker", totalValue: "100.00", usdEquivalentBalance: "500.00" };
    const linked = { id: 2, name: "Linked", totalValue: "40.00", usdEquivalentBalance: "40.00", parentId: 1 };
    const rows = factorySupplierBalanceRows([broker, linked]);
    expect(rows.map((row) => row.statementBalance)).toEqual([500, 40]);
    expect(supplierBalanceTotal(rows)).toBe(140);
  });

  it("preserves missing statement FX instead of showing zero", () => {
    const rows = factorySupplierBalanceRows([
      { id: 1, name: "Supplier", totalValue: "12.00", usdEquivalentBalance: null },
    ]);
    expect(rows[0]?.statementBalance).toBeNull();
    expect(supplierBalanceTotal(rows)).toBe(12);
  });

  it("does not report an incomplete ledger total as zero or a partial sum", () => {
    const rows = erpSupplierBalanceRows([
      { id: 1, legalName: "Alpha", balance: 10 },
      { id: 2, legalName: "Beta", balance: null },
    ]);
    expect(supplierBalanceTotal(rows)).toBeNull();
    expect(supplierBalanceTotal([])).toBe(0);
  });

  it("leaves out settled suppliers but keeps small, debit and unavailable balances", () => {
    const rows = erpSupplierBalanceRows([
      { id: 1, legalName: "Credit", balance: "0.01" },
      { id: 2, legalName: "Debit", balance: -5 },
      { id: 3, legalName: "Settled", balance: "0.00" },
      { id: 4, legalName: "Residue", balance: -0.0000001 },
      { id: 5, legalName: "Unknown", balance: null },
    ]);
    expect(withoutZeroBalances(rows).map((row) => row.name)).toEqual(["Credit", "Debit", "Unknown"]);
  });
});

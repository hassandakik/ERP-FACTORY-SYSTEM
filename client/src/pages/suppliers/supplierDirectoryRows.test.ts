import { describe, expect, it } from "vitest";
import { isZeroBalance, supplierBalanceSides, visibleSuppliers } from "./supplierDirectoryRows";

const suppliers = [
  { legalName: "Zed", balance: 375 },
  { legalName: "Acme", balance: -20 },
  { legalName: "New Mill", balance: 0 },
  { legalName: "Residue", balance: 0.0000001 },
];
const names = (result: { rows: { legalName: string }[] }) => result.rows.map((row) => row.legalName);

describe("supplier directory rows", () => {
  it("treats only a balance that shows as 0.00 as zero", () => {
    expect([0, "0.00", 0.001, -0.004].map(isZeroBalance)).toEqual([true, true, true, true]);
    expect([0.01, -0.01, "5", null, undefined].map(isZeroBalance)).toEqual([false, false, false, false, false]);
  });

  it("hides zero balances and counts them", () => {
    const hidden = visibleSuppliers(suppliers, { search: " ", hideZero: true });
    expect(names(hidden)).toEqual(["Acme", "Zed"]);
    expect(hidden.hiddenZeroCount).toBe(2);
    const all = visibleSuppliers(suppliers, { search: "", hideZero: false });
    expect(names(all)).toEqual(["Acme", "New Mill", "Residue", "Zed"]);
    expect(all.hiddenZeroCount).toBe(0);
  });

  it("finds a zero-balance supplier by name while they are hidden", () => {
    const found = visibleSuppliers(suppliers, { search: "new", hideZero: true });
    expect(names(found)).toEqual(["New Mill"]);
    expect(found.hiddenZeroCount).toBe(0);
  });

  it("lists one side of the balance, without counting the rest as hidden zeros", () => {
    const weOwe = visibleSuppliers(suppliers, { search: "", hideZero: true, side: "weOwe" });
    expect(names(weOwe)).toEqual(["Zed"]);
    expect(weOwe.hiddenZeroCount).toBe(0);
    expect(names(visibleSuppliers(suppliers, { search: "", hideZero: false, side: "owedToUs" }))).toEqual(["Acme"]);
    expect(names(visibleSuppliers(suppliers, { search: "zed", hideZero: true, side: "owedToUs" }))).toEqual([]);
  });

  it("keeps what we owe apart from what is owed to us", () => {
    expect(supplierBalanceSides(suppliers.slice(0, 3))).toEqual({ weOwe: 375, owedToUs: 20, net: 355 });
    expect(supplierBalanceSides([])).toEqual({ weOwe: 0, owedToUs: 0, net: 0 });
  });
});

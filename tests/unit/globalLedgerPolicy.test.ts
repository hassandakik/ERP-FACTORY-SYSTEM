import { describe, expect, it } from "vitest";
import {
  globalLedgerAccountKey,
  placeLedgerPin,
  isGlobalLedgerCompanyType,
  parseGlobalLedgerAccountKey,
  compareGlobalLedgerNames,
  globalLedgerAccountMatches,
  isGlobalLedgerGroupId,
  getGlobalLedgerCatalogGroupIds,
  isGlobalLedgerZeroBalance,
  filterGlobalLedgerZeroBalances,
} from "../../shared/globalLedgerPolicy";

describe("Global Ledger company isolation", () => {
  it("permits ERP, Properties and Supplier Partner only", () => {
    for (const type of ["erp", "properties", "supplier_partner"]) expect(isGlobalLedgerCompanyType(type)).toBe(true);
    for (const type of ["factory", "factory_v2", "retail", null, undefined, "unknown"])
      expect(isGlobalLedgerCompanyType(type)).toBe(false);
  });
  it("accepts only canonical positive integer company and account identifiers", () => {
    expect(parseGlobalLedgerAccountKey("1:fixed-asset:42")).toEqual({
      companyId: 1,
      type: "fixedAsset",
      accountId: 42,
      key: "1:fixedAsset:42",
    });
    for (const key of [
      "01:ledger:42",
      "1:unknown:42",
      "1:ledger:0",
      "1:ledger:2147483648",
      "1:ledger:42:extra",
      "1:ledger:42\n",
      null,
    ]) {
      expect(parseGlobalLedgerAccountKey(key)).toBeNull();
    }
  });
  it("sorts alphabetically and searches groups, amounts, codes and companies", () => {
    expect(["Zeta", "alpha", "Bravo"].sort(compareGlobalLedgerNames)).toEqual(["alpha", "Bravo", "Zeta"]);
    const account = {
      name: "Eurogulf",
      code: "EG-10",
      type: "supplier",
      balance: "1234.50",
      balanceSide: "Cr",
      sourceCompanyName: "Kinshasa",
      groupName: "Transport Agents",
    };
    for (const query of [
      "eurogulf",
      "transport agents",
      "1234.50",
      "$1,234.50",
      "EG10",
      "kinshasa",
      "credit",
      "kinshasa 1234.50",
    ]) {
      expect(globalLedgerAccountMatches(query, account, "$1,234.50")).toBe(true);
    }
    expect(globalLedgerAccountMatches("Lubumbashi", account, "$1,234.50")).toBe(false);
    expect(isGlobalLedgerGroupId("7e6b22d4-b395-4aef-9294-56f5cc0fcb69")).toBe(true);
    expect(isGlobalLedgerGroupId("invalid")).toBe(false);
  });
  it("identifies explicit chart groups and legacy ledger parents without treating other account types as groups", () => {
    const catalog = [
      { type: "ledger", accountId: 1, subType: "Group" },
      { type: "ledger", accountId: 2, subType: null },
      { type: "ledger", accountId: 3, parentId: 2 },
      { type: "ledger", accountId: 4 },
      { type: "supplier", accountId: 1, subType: "Group" },
      { type: "bank", accountId: 5, parentId: 4 },
    ];
    expect([...getGlobalLedgerCatalogGroupIds(catalog)].sort()).toEqual([1, 2]);
    expect(catalog).toHaveLength(6);
  });
  it("hides only zero-balance accounts by default and restores them without mutating saved rows", () => {
    const accounts = [
      { id: "a", balance: "0.00" },
      { id: "b", balance: 0 },
      { id: "c", balance: -0 },
      { id: "d", balance: 0.01 },
      { id: "e", balance: "-25.00" },
      { id: "f", balance: null },
      { id: "g", balance: "" },
    ];
    expect(filterGlobalLedgerZeroBalances(accounts, false).map((row) => row.id)).toEqual(["d", "e", "f", "g"]);
    expect(filterGlobalLedgerZeroBalances(accounts, true)).toEqual(accounts);
    expect(accounts).toHaveLength(7);
    expect(isGlobalLedgerZeroBalance("0.001")).toBe(false);
    expect(isGlobalLedgerZeroBalance(undefined)).toBe(false);
  });

  it("canonicalizes fixed-asset keys and searches ungrouped, debit and non-numeric balances", () => {
    expect(globalLedgerAccountKey(3, "fixed-asset", 4)).toBe("3:fixedAsset:4");
    expect(parseGlobalLedgerAccountKey("2147483648:ledger:1")).toBeNull();
    const account = {
      name: "Petty Cash",
      code: "PC",
      type: "ledger",
      balance: "n/a",
      balanceSide: "Dr",
      sourceCompanyName: "Goma",
    };
    expect(globalLedgerAccountMatches("ungrouped", account, "")).toBe(true);
    expect(globalLedgerAccountMatches("debit", account, "")).toBe(true);
    expect(globalLedgerAccountMatches("credit", account, "")).toBe(false);
    const sideless = { ...account, balance: 5, balanceSide: null, groupName: null };
    expect(globalLedgerAccountMatches("5.00", sideless, "")).toBe(true);
    expect(globalLedgerAccountMatches("debit", sideless, "")).toBe(false);
  });

  it("distinguishes the same account identifiers in different companies and account types", () => {
    expect(globalLedgerAccountKey(1, "ledger", 42)).not.toBe(globalLedgerAccountKey(2, "ledger", 42));
    expect(globalLedgerAccountKey(1, "ledger", 42)).not.toBe(globalLedgerAccountKey(1, "supplier", 42));
  });
});

describe("Shared ledger placement", () => {
  const members = new Set(["a", "b", "c", "hidden"]);
  it("seeds the first order and supports either end", () => {
    const initialOrder = ["a", "b", "c"];
    const first = placeLedgerPin([], members, "c", { initialOrder, anchor: "a", after: false });
    expect(first).toEqual(["c", "a", "b"]);
    expect(placeLedgerPin(first ?? [], members, "a", { initialOrder, anchor: "b", after: true })).toEqual([
      "c",
      "b",
      "a",
    ]);
  });
  it("preserves unseen accounts and prunes stale entries when moving into another group", () => {
    const saved = ["hidden", "gone", "b", "a"];
    expect(placeLedgerPin(saved, members, "c", { anchor: "b", after: true, initialOrder: ["a", "b"] })).toEqual([
      "hidden",
      "b",
      "c",
      "a",
    ]);
  });
  it("rejects a stale target", () => {
    expect(placeLedgerPin([], members, "a", { anchor: "gone", after: false, initialOrder: ["gone"] })).toBeNull();
  });
});

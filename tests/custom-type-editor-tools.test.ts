import { describe, expect, it } from "vitest";
import {
  CUSTOM_TYPE_PRESETS,
  duplicateCustomType,
  newCustomType,
  setBusinessGrants,
  setCustomActionRestrictions,
  setSelectedKeys,
} from "@shared/customTypeEditorTools";
import { customTypeGrantError } from "@shared/customUserTypes";
import {
  describeAccountingPosting,
  financialStatementCategory,
  isRentalPostingAccountCode,
} from "../server/services/accounting/unifiedAccountingFoundation";

describe("custom user type editor", () => {
  it("starts blank, or from a preset that passes the permission check", () => {
    expect(newCustomType("t1")).toEqual({
      id: "t1",
      name: "",
      members: [],
      grants: [],
      factoryPages: [],
      businessActions: [],
    });
    for (const preset of CUSTOM_TYPE_PRESETS) {
      const type = newCustomType("t2", "Team", preset);
      expect(type.grants.length + (type.factoryPages ?? []).length).toBeGreaterThan(0);
      expect(customTypeGrantError(type)).toBeNull();
    }
    expect(newCustomType("t3", "Books", "accountant")).toMatchObject({ factoryPages: [] });
  });
  it("copies permissions but not members", () => {
    const source = { ...newCustomType("t1", "Team", "warehouse"), members: [4, 5] };
    const copy = duplicateCustomType(source, "t9", "Team 2");
    expect(copy).toMatchObject({ id: "t9", name: "Team 2", members: [], grants: source.grants });
    expect(copy.grants).not.toBe(source.grants);
  });
  it("switches keys on and off without duplicates", () => {
    expect(setSelectedKeys(["a"], ["a", "b"], true)).toEqual(["a", "b"]);
    expect(setSelectedKeys(["a", "b"], ["a"], false)).toEqual(["b"]);
  });
  it("adds supported business actions, one day for deletion, and keeps existing limits", () => {
    const actions = [
      { resource: "erp.suppliers", action: "create" },
      { resource: "erp.suppliers", action: "delete" },
      { resource: "erp.sales", action: "delete" },
    ] as const;
    expect(setBusinessGrants([], actions, true)).toEqual([
      { resource: "erp.suppliers", action: "create" },
      { resource: "erp.suppliers", action: "delete", days: 1 },
    ]);
    const kept = [{ resource: "erp.suppliers", action: "delete", days: 30 }] as const;
    expect(setBusinessGrants(kept, actions.slice(1), true)).toEqual(kept);
    expect(setBusinessGrants(kept, actions, false)).toEqual([]);
  });
  it("clears every strict option when action limits are switched off", () => {
    const strict = {
      ...newCustomType("t1", "Team"),
      strictDataReads: true as const,
      maskFinancialFields: true as const,
      customRoutePaths: ["/x"],
      pageActionSignatures: ["GET /x"],
    };
    expect(setCustomActionRestrictions(strict, true)).toEqual({ ...strict, businessActions: [] });
    expect(setCustomActionRestrictions(strict, false)).toMatchObject({
      businessActions: undefined,
      strictDataReads: undefined,
      maskFinancialFields: undefined,
      customRoutePaths: undefined,
      pageActionSignatures: undefined,
    });
  });
});

describe("accounting posting descriptions", () => {
  const posting = { companyId: 3, sourceId: " 12 ", voucherDate: " 2026-06-01 " };
  it.each([
    ["rental-invoice", "erp", "RENTALS", "ERP"],
    ["rent-payment", " factory ", "RENTALS", "FACTORY"],
    ["Rental-invoice", "PROPERTIES", "RENTALS", "PROPERTIES"],
    ["rental-invoice", "OTHER", "RENTALS", null],
    ["invoice", "PROPERTIES", "RENTALS", null],
    ["invoice", "FACTORY", "FACTORY", null],
    ["invoice", "ERP", "ERP", null],
    ["invoice", null, "UNKNOWN", null],
    ["invoice", " ", "UNKNOWN", null],
  ])("places %s from %s in %s", (sourceType, sourceModule, domain, rentalOrigin) => {
    expect(describeAccountingPosting({ ...posting, sourceType, sourceModule })).toMatchObject({
      domain,
      rentalOrigin,
      sourceId: "12",
      effectiveBusinessDate: "2026-06-01",
      transactionCurrency: null,
    });
  });
  it("prefers the effective date and normalizes the currency", () => {
    const input = { ...posting, sourceType: " invoice ", effectiveDate: "2026-06-05", currency: " eur " };
    expect(describeAccountingPosting(input)).toMatchObject({
      sourceType: "invoice",
      effectiveBusinessDate: "2026-06-05",
      transactionCurrency: "EUR",
      storedSourceModule: null,
    });
  });
  it("recognises rental account codes and cost of sales", () => {
    expect([null, "", "RENT-INC", "rent-inc-4", "RENT-INC-", "RENTAL"].map(isRentalPostingAccountCode)).toEqual([
      false,
      false,
      true,
      true,
      false,
      false,
    ]);
    expect(financialStatementCategory({ code: "cogs", accountType: "Expense" })).toBe("cost_of_sales");
    expect(financialStatementCategory({ accountType: "Expense", subType: "COGS" })).toBe("cost_of_sales");
    expect(financialStatementCategory({ accountType: "Expense" })).toBe("expense");
    expect(financialStatementCategory({ accountType: "Asset" })).toBe("asset");
    expect(financialStatementCategory({ accountType: null })).toBe("unknown");
  });
});

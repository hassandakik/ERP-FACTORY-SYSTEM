import { describe, expect, it } from "vitest";
import {
  canUseFactorySurface,
  factoryPageOwnsAccountsAllRead,
  factoryPageOwnsRawMaterialsPicker,
} from "@/lib/factoryClientAccess";
import type { FactoryMyAccess } from "@shared/apiTypes";

function access(overrides: Partial<FactoryMyAccess> = {}): FactoryMyAccess {
  return {
    fullAccess: false,
    pageKeys: ["factory/payroll-hub"],
    hasErpAccess: true,
    hasFactoryAccess: true,
    hiddenCostFields: [],
    hideAllCosts: false,
    companyId: 1,
    companyName: "Factory",
    ...overrides,
  };
}

describe("Factory client access edge cases", () => {
  it("refuses users without Factory access or without the page", () => {
    expect(canUseFactorySurface(access({ hasFactoryAccess: false }), "factory/payroll-hub")).toBe(false);
    expect(canUseFactorySurface(access(), "factory/raw-materials")).toBe(false);
  });

  it("treats missing hidden-field rows as nothing hidden", () => {
    expect(
      canUseFactorySurface(access({ hiddenCostFields: undefined }), "factory/payroll-hub", ["hide_tab_workers_report"])
    ).toBe(true);
  });

  it("lets only the Accounts-all owners read every account", () => {
    expect(factoryPageOwnsAccountsAllRead("/factory/accounts")).toBe(true);
    expect(factoryPageOwnsAccountsAllRead("/factory/invoicing")).toBe(false);
  });

  it("reads the Raw Materials picker URL from a Request and refuses a malformed URL", () => {
    const picker = new Request(new URL("/api/ledger-accounts?profile=picker", window.location.origin));
    expect(factoryPageOwnsRawMaterialsPicker("/factory/raw-materials", picker)).toBe(true);
    expect(factoryPageOwnsRawMaterialsPicker("/factory/raw-materials", "http://[malformed")).toBe(false);
  });
});

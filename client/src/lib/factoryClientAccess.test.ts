import { describe, expect, it } from "vitest";
import type { FactoryMyAccess } from "@shared/apiTypes";
import {
  canUseFactorySurface,
  factoryPageOwnsAccountsAllRead,
  factoryPageOwnsRawMaterialsPicker,
  factoryPageOwnsSharedAccountingRead,
} from "./factoryClientAccess";

function access(overrides: Partial<FactoryMyAccess> = {}): FactoryMyAccess {
  return {
    fullAccess: false,
    pageKeys: ["factory/accounts"],
    hasErpAccess: false,
    hasFactoryAccess: true,
    hiddenCostFields: [],
    hideAllCosts: false,
    companyId: 3,
    companyName: "Factory",
    ...overrides,
  };
}

describe("canUseFactorySurface", () => {
  it("refuses without access, without Factory access or without the page", () => {
    expect(canUseFactorySurface(undefined, "factory/accounts")).toBe(false);
    expect(canUseFactorySurface(access({ hasFactoryAccess: false }), "factory/accounts")).toBe(false);
    expect(canUseFactorySurface(access(), "factory/vouchers")).toBe(false);
  });

  it("allows full access and assigned pages whose required tabs are visible", () => {
    expect(canUseFactorySurface(access({ fullAccess: true, pageKeys: [] }), "factory/vouchers")).toBe(true);
    expect(canUseFactorySurface(access(), "factory/accounts", ["costs"])).toBe(true);
    expect(canUseFactorySurface(access({ hiddenCostFields: ["costs"] }), "factory/accounts", ["costs"])).toBe(false);
  });

  it("treats a cached access record without hidden cost fields as hiding nothing", () => {
    // Access cached by an older client build can lack the field entirely.
    const { hiddenCostFields: _omitted, ...older } = access();
    expect(canUseFactorySurface(older as FactoryMyAccess, "factory/accounts", ["costs"])).toBe(true);
  });
});

describe("shared accounting read owners", () => {
  it("names the pages that own shared accounting and Accounts All reads", () => {
    expect(factoryPageOwnsSharedAccountingRead("/factory/invoicing")).toBe(true);
    expect(factoryPageOwnsSharedAccountingRead("/factory/raw-materials")).toBe(false);
    expect(factoryPageOwnsSharedAccountingRead("/not-a-factory-page")).toBe(false);
    expect(factoryPageOwnsAccountsAllRead("/factory/accounts")).toBe(true);
    expect(factoryPageOwnsAccountsAllRead("/factory/account-groups")).toBe(false);
    expect(factoryPageOwnsAccountsAllRead("/not-a-factory-page")).toBe(false);
  });
});

describe("factoryPageOwnsRawMaterialsPicker", () => {
  const page = "/factory/raw-materials";
  const picker = "/api/ledger-accounts?profile=picker";

  it("allows only the same-origin ledger account picker from Raw Materials", () => {
    expect(factoryPageOwnsRawMaterialsPicker(page, picker)).toBe(true);
    expect(factoryPageOwnsRawMaterialsPicker(page, new URL(picker, window.location.origin))).toBe(true);
    expect(factoryPageOwnsRawMaterialsPicker(page, new Request(new URL(picker, window.location.origin)))).toBe(true);
    expect(factoryPageOwnsRawMaterialsPicker("/factory/accounts", picker)).toBe(false);
  });

  it("refuses other origins, paths, profiles, hidden accounts, company overrides and bad URLs", () => {
    expect(
      factoryPageOwnsRawMaterialsPicker(page, "https://elsewhere.example/api/ledger-accounts?profile=picker")
    ).toBe(false);
    expect(factoryPageOwnsRawMaterialsPicker(page, "/api/accounts?profile=picker")).toBe(false);
    expect(factoryPageOwnsRawMaterialsPicker(page, "/api/ledger-accounts")).toBe(false);
    expect(factoryPageOwnsRawMaterialsPicker(page, "/api/ledger-accounts?profile=picker&profile=picker")).toBe(false);
    expect(factoryPageOwnsRawMaterialsPicker(page, "/api/ledger-accounts?profile=full")).toBe(false);
    expect(factoryPageOwnsRawMaterialsPicker(page, `${picker}&includeHidden=true`)).toBe(false);
    expect(factoryPageOwnsRawMaterialsPicker(page, `${picker}&companyId=4`)).toBe(false);
    expect(factoryPageOwnsRawMaterialsPicker(page, "http://[invalid")).toBe(false);
  });
});

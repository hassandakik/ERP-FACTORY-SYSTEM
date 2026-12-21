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
    pageKeys: ["factory/stock-entry"],
    hasErpAccess: false,
    hasFactoryAccess: true,
    hiddenCostFields: [],
    hideAllCosts: false,
    companyId: 1,
    companyName: "Factory",
    ...overrides,
  };
}

describe("canUseFactorySurface", () => {
  it("denies without an access snapshot or Factory access", () => {
    expect(canUseFactorySurface(undefined, "factory/stock-entry")).toBe(false);
    expect(canUseFactorySurface(access({ hasFactoryAccess: false }), "factory/stock-entry")).toBe(false);
  });

  it("allows full access regardless of page keys", () => {
    expect(canUseFactorySurface(access({ fullAccess: true, pageKeys: [] }), "factory/accounts")).toBe(true);
  });

  it("requires the page key and every required visible tab", () => {
    expect(canUseFactorySurface(access(), "factory/accounts")).toBe(false);
    expect(canUseFactorySurface(access(), "factory/stock-entry", ["cost"])).toBe(true);
    expect(canUseFactorySurface(access({ hiddenCostFields: ["cost"] }), "factory/stock-entry", ["cost"])).toBe(false);
  });
});

describe("Factory shared accounting read owners", () => {
  it("lists only the pages that own shared accounting reads", () => {
    expect(factoryPageOwnsSharedAccountingRead("/factory/account-groups")).toBe(true);
    expect(factoryPageOwnsSharedAccountingRead("/factory/stock-entry")).toBe(false);
    expect(factoryPageOwnsSharedAccountingRead("/not-factory")).toBe(false);
  });

  it("lists only the pages that own the all-accounts read", () => {
    expect(factoryPageOwnsAccountsAllRead("/factory/vouchers")).toBe(true);
    expect(factoryPageOwnsAccountsAllRead("/factory/account-groups")).toBe(false);
    expect(factoryPageOwnsAccountsAllRead("/not-factory")).toBe(false);
  });
});

describe("factoryPageOwnsRawMaterialsPicker", () => {
  const page = "/factory/raw-materials";

  it("allows only the same-origin ledger-accounts picker without hidden accounts or a company override", () => {
    expect(factoryPageOwnsRawMaterialsPicker(page, "/api/ledger-accounts?profile=picker")).toBe(true);
    expect(
      factoryPageOwnsRawMaterialsPicker(
        page,
        new Request(`${window.location.origin}/api/ledger-accounts?profile=picker&includeHidden=false`)
      )
    ).toBe(true);
    expect(
      factoryPageOwnsRawMaterialsPicker(page, new URL("/api/ledger-accounts?profile=picker", window.location.origin))
    ).toBe(true);
  });

  it("refuses other pages, origins, paths and query shapes", () => {
    expect(factoryPageOwnsRawMaterialsPicker("/factory/stock-entry", "/api/ledger-accounts?profile=picker")).toBe(
      false
    );
    expect(
      factoryPageOwnsRawMaterialsPicker(page, "https://elsewhere.example/api/ledger-accounts?profile=picker")
    ).toBe(false);
    expect(factoryPageOwnsRawMaterialsPicker(page, "/api/ledger-accounts/1?profile=picker")).toBe(false);
    expect(factoryPageOwnsRawMaterialsPicker(page, "/api/ledger-accounts")).toBe(false);
    expect(factoryPageOwnsRawMaterialsPicker(page, "/api/ledger-accounts?profile=full")).toBe(false);
    expect(factoryPageOwnsRawMaterialsPicker(page, "/api/ledger-accounts?profile=picker&profile=picker")).toBe(false);
    expect(factoryPageOwnsRawMaterialsPicker(page, "/api/ledger-accounts?profile=picker&includeHidden=true")).toBe(
      false
    );
    expect(factoryPageOwnsRawMaterialsPicker(page, "/api/ledger-accounts?profile=picker&companyId=2")).toBe(false);
  });

  it("refuses a URL it cannot parse", () => {
    expect(factoryPageOwnsRawMaterialsPicker(page, "http://[invalid")).toBe(false);
  });
});

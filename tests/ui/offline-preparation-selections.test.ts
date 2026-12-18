import { defined } from "@shared/defined";
import { beforeEach, describe, expect, it } from "vitest";
import {
  loadOfflinePreparationSelections,
  preparationVariantKey,
  saveOfflinePreparationSelections,
  plannedOfflinePreparationRecipes,
  validatePreparationSelections,
} from "@/lib/offline/offlinePreparationSelections";
import { sanitizeOfflineSnapshotBody } from "@/lib/offline/sanitizeOfflineSnapshot";

const actor = { companyId: 7, userId: "actor-a" };
const selection = {
  enabled: true,
  startDate: "2026-12-01",
  endDate: "2026-12-11",
  sort: "desc" as const,
  hideHistoricalOtw: true,
  pageSize: 100 as const,
};

describe("bounded offline preparation selections", () => {
  beforeEach(() => localStorage.clear());

  it("stores choices under the exact actor and company and builds one canonical Daybook variant", () => {
    saveOfflinePreparationSelections(actor, selection);
    expect(loadOfflinePreparationSelections(actor)?.daybook).toEqual(selection);
    expect(loadOfflinePreparationSelections(actor)?.stockItems).toEqual({
      enabled: false,
      search: "",
      active: "all",
      pageSize: 100,
    });
    expect(loadOfflinePreparationSelections(actor)?.salesDetail).toMatchObject({
      enabled: false,
      startDate: selection.startDate,
      endDate: selection.endDate,
      pageSize: 100,
    });
    expect(loadOfflinePreparationSelections(actor)?.singleCapture).toEqual({
      containers: false,
      accounts: false,
      parties: false,
      posCustomers: false,
      priceListLocationId: null,
      combinedInventory: false,
      netPositionToDate: null,
      netProfitStartDate: null,
      netProfitEndDate: null,
      supplierProfit: null,
      salesComparison: null,
      salesSummary: null,
      openingStockLocationIds: null,
      transferHistory: null,
      stockInSales: null,
      itemMarket: null,
      stockQueryPage: null,
      offloadSearch: null,
      locationStockMovements: null,
      ledgerMonthly: null,
      ledgerPeriod: null,
      posDaybook: null,
    });
    expect(loadOfflinePreparationSelections({ ...actor, companyId: 8 })).toBeNull();
    expect(loadOfflinePreparationSelections({ ...actor, userId: "actor-b" })).toBeNull();

    const [recipe] = plannedOfflinePreparationRecipes(actor);
    expect(recipe).toEqual({
      page: "/daybook",
      url: "/api/daybook?endDate=2026-12-11&hideHistoricalOtw=1&page=1&pageSize=100&profile=page&sort=desc&sortOrder=desc&startDate=2026-12-01",
      headers: [],
    });
    expect(preparationVariantKey(actor, recipe)).not.toBe(preparationVariantKey({ ...actor, companyId: 8 }, recipe));
  });

  it("binds single captures to explicit choices and one exact Price List location", () => {
    const base = saveOfflinePreparationSelections(actor, selection, undefined, undefined, undefined, {
      containers: true,
      accounts: true,
      parties: true,
      posCustomers: true,
      priceListLocationId: 61,
      combinedInventory: true,
      netPositionToDate: "2026-12-11",
      netProfitStartDate: "2026-12-01",
      netProfitEndDate: "2026-12-11",
      supplierProfit: {
        supplierId: 2,
        groupId: null,
        startDate: "2026-12-01",
        endDate: "2026-12-11",
        grouping: "daily",
      },
      salesComparison: { companyCodes: ["A", "B"], startDate: "2026-12-01", endDate: "2026-12-11" },
      salesSummary: {
        startDate: "2026-12-01",
        endDate: "2026-12-11",
        grouping: "monthly",
        mergeView: false,
        profitFilter: "positive",
        search: "fabric",
        locationIds: [61],
        stockGroupIds: [4],
      },
      openingStockLocationIds: [61, 62],
      transferHistory: { startDate: "2026-12-02", endDate: "2026-12-09" },
      stockInSales: null,
      itemMarket: null,
      stockQueryPage: null,
      offloadSearch: null,
      locationStockMovements: null,
      ledgerMonthly: null,
      ledgerPeriod: null,
      posDaybook: null,
    });
    expect(base.singleCapture.priceListLocationId).toBe(61);
    expect(base.singleCapture.combinedInventory).toBe(true);
    expect(base.singleCapture.salesSummary).toEqual({
      startDate: "2026-12-01",
      endDate: "2026-12-11",
      grouping: "monthly",
      mergeView: false,
      profitFilter: "positive",
      search: "fabric",
      locationIds: [61],
      stockGroupIds: [4],
    });
    expect(base.singleCapture.openingStockLocationIds).toEqual([61, 62]);
    expect(base.singleCapture.transferHistory).toEqual({ startDate: "2026-12-02", endDate: "2026-12-09" });
    expect(
      validatePreparationSelections(actor, {
        ...base,
        singleCapture: { ...base.singleCapture, priceListLocationId: 0 },
      })
    ).toBeNull();
    expect(
      validatePreparationSelections(actor, {
        ...base,
        singleCapture: { ...base.singleCapture, netPositionToDate: "2026-02-30" },
      })
    ).toBeNull();
    expect(
      validatePreparationSelections(actor, {
        ...base,
        singleCapture: { ...base.singleCapture, netProfitEndDate: null },
      })
    ).toBeNull();
    expect(
      validatePreparationSelections(actor, {
        ...base,
        singleCapture: { ...base.singleCapture, accounts: "yes" },
      })
    ).toBeNull();
    expect(
      validatePreparationSelections(actor, {
        ...base,
        singleCapture: {
          ...base.singleCapture,
          salesSummary: {
            ...defined(base.singleCapture.salesSummary, "base.singleCapture.salesSummary"),
            grouping: "weekly",
          },
        },
      })
    ).toBeNull();
    expect(
      validatePreparationSelections(actor, {
        ...base,
        singleCapture: { ...base.singleCapture, openingStockLocationIds: [61, 61] },
      })
    ).toBeNull();
    expect(
      validatePreparationSelections(actor, {
        ...base,
        singleCapture: { ...base.singleCapture, transferHistory: { startDate: "2026-12-10", endDate: "2026-12-01" } },
      })
    ).toBeNull();
  });

  it("keeps prior saved selections usable when Sales Summary was not yet selectable", () => {
    const current = saveOfflinePreparationSelections(actor, selection);
    const singleCapture: Partial<typeof current.singleCapture> = { ...current.singleCapture };
    delete singleCapture.salesSummary;
    const prior = { ...current, singleCapture };
    expect(validatePreparationSelections(actor, prior)?.singleCapture.salesSummary).toBeNull();
  });

  it("stores an exact bounded Stock Items selection and rejects unsafe search input", () => {
    saveOfflinePreparationSelections(
      actor,
      selection,
      { enabled: false, locationId: null, pageSize: 100 },
      { enabled: true, search: "cloth", active: "true", pageSize: 250 }
    );
    expect(loadOfflinePreparationSelections(actor)?.stockItems).toEqual({
      enabled: true,
      search: "cloth",
      active: "true",
      pageSize: 250,
    });
    const saved = defined(loadOfflinePreparationSelections(actor), "loadOfflinePreparationSelections");
    expect(
      validatePreparationSelections(actor, { ...saved, stockItems: { ...saved.stockItems, search: "x".repeat(101) } })
    ).toBeNull();
  });

  it("does not create work for a disabled selection", () => {
    saveOfflinePreparationSelections(actor, { ...selection, enabled: false });
    expect(plannedOfflinePreparationRecipes(actor)).toEqual([]);
  });

  it("rejects invalid dates, overlong ranges, and a mismatched actor scope", () => {
    const base = { basis: "offline-preparation-selections-v1", ...actor, daybook: selection };
    expect(validatePreparationSelections(actor, { ...base, companyId: 9 })).toBeNull();
    expect(
      validatePreparationSelections(actor, { ...base, daybook: { ...selection, startDate: "2026-02-30" } })
    ).toBeNull();
    expect(
      validatePreparationSelections(actor, {
        ...base,
        daybook: { ...selection, startDate: "2025-01-01", endDate: "2026-12-11" },
      })
    ).toBeNull();
  });

  it("uses the same bounded ID lists for detail, stock in sales and summary", () => {
    const saved = saveOfflinePreparationSelections(actor, selection);
    const validate = (ids: number[]) => {
      const filters = { ...saved.salesDetail, locationIds: ids, stockGroupIds: [9], grouping: "daily" };
      const summary = { ...filters, mergeView: false, profitFilter: "all" };
      return [
        { ...saved, salesDetail: filters },
        { ...saved, singleCapture: { ...saved.singleCapture, stockInSales: filters } },
        { ...saved, singleCapture: { ...saved.singleCapture, salesSummary: summary } },
      ].map((input) => validatePreparationSelections(actor, input));
    };
    const maximum = Array.from({ length: 100 }, (_, index) => index + 1);
    for (const result of validate(maximum)) expect(result).not.toBeNull();
    for (const ids of [[0], [3, 3], [1.5], [Number.MAX_SAFE_INTEGER + 1], [...maximum, 101], new Array<number>(1)]) {
      expect(validate(ids)).toEqual([null, null, null]);
    }
  });

  it("rejects ambiguous or unsafe stock group names in a saved item market filter", () => {
    const saved = saveOfflinePreparationSelections(actor, selection);
    for (const name of ["", " EG", "GS ", "EG,GS", "EG\0", "x".repeat(101)]) {
      const itemMarket = { ...selection, stockGroupNames: [name], search: "" };
      const input = { ...saved, singleCapture: { ...saved.singleCapture, itemMarket } };
      expect(validatePreparationSelections(actor, input)).toBeNull();
    }
  });

  it("keeps exact Inventory page metadata while removing cost fields", () => {
    const sanitized = JSON.parse(
      sanitizeOfflineSnapshotBody(
        "/api/inventory?locationId=4&page=2&pageSize=2",
        JSON.stringify({
          page: 2,
          pageSize: 2,
          total: 4,
          totalPages: 2,
          revision: "r1",
          data: [{ inventoryId: 3, locationId: 4, quantity: "7.000", averageRate: "99", totalValue: "693" }],
        })
      )
    );
    expect(sanitized).toMatchObject({ page: 2, pageSize: 2, total: 4, totalPages: 2, revision: "r1" });
    expect(sanitized.data[0]).toEqual({ inventoryId: 3, locationId: 4, quantity: "7.000" });
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { resolveErpNetPositionStock } from "../server/services/accounting/erpNetPositionStockSource";
import {
  erpOtwSource,
  readErpNetPositionOtw,
  type ErpOtwContext,
} from "../server/services/accounting/erp-net-position-otw/erpNetPositionOtw";

const harness = vi.hoisted(() => ({
  stock: vi.fn(),
  select: vi.fn(),
  where: vi.fn(),
  execute: vi.fn(),
  // The Properties cut-over OTW read (readPropertiesCutoverOtw) runs one raw
  // query before the containers read; no enrolled trades means no exclusions
  // and no added value.
  cutoverExecute: vi.fn(),
}));

vi.mock("../server/db", () => ({
  db: {
    select: harness.select,
    execute: harness.cutoverExecute,
  },
}));
vi.mock("../server/services/inventory/stock-valuation/stockValuation", () => ({ companyStockValue: harness.stock }));
vi.mock("@shared/schema", () => ({
  containers: {
    companyId: "company_id",
    status: "status",
    importDate: "import_date",
    offloadDate: "offload_date",
    grandTotal: "grand_total",
    itemsTotal: "items_total",
  },
}));
vi.mock("drizzle-orm", () => ({
  and: (...conditions: unknown[]) => ({ op: "and", conditions }),
  or: (...conditions: unknown[]) => ({ op: "or", conditions }),
  eq: (field: unknown, value: unknown) => ({ op: "eq", field, value }),
  lte: (field: unknown, value: unknown) => ({ op: "lte", field, value }),
  isNull: (field: unknown) => ({ op: "null", field }),
  sql: (parts: TemplateStringsArray, ...values: unknown[]) => ({ parts: [...parts], values }),
}));

const context = (overrides: Partial<ErpOtwContext> = {}): ErpOtwContext => ({
  companyId: 17,
  asOf: "2026-11-01",
  report: "live",
  ledgerStock: false,
  isSupplierPartner: false,
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  harness.stock.mockResolvedValue("19.25");
  harness.execute.mockResolvedValue([{ grandTotal: "0.00", itemsTotal: "25.50" }]);
  harness.where.mockReturnValue({ execute: harness.execute });
  harness.select.mockReturnValue({ from: () => ({ where: harness.where }) });
  harness.cutoverExecute.mockResolvedValue({ rows: [] });
});

describe("ERP report stock sources", () => {
  it("does not fall through from zero or negative Retail valuations", async () => {
    for (const value of [0, -5, 42]) {
      expect(await resolveErpNetPositionStock(17, null, true, { value })).toEqual({
        value,
        source: "retail-projection",
      });
    }
    expect(harness.stock).not.toHaveBeenCalled();
  });

  it("uses the existing authoritative valuation only for ERP non-ledger inventory", async () => {
    expect(await resolveErpNetPositionStock(17, null, true, null)).toEqual({ value: 0, source: "ledger" });
    expect(harness.stock).not.toHaveBeenCalled();
    expect(await resolveErpNetPositionStock(17, "2026-11-01", false, null)).toEqual({
      value: 19.25,
      source: "erp-location-inventory",
    });
    expect(harness.stock).toHaveBeenCalledWith(expect.any(Object), 17, "2026-11-01");
  });

  it("preserves the existing supplier-partner report difference", () => {
    expect(erpOtwSource(context({ isSupplierPartner: true }))).toBe("supplier-partner");
    expect(erpOtwSource(context({ isSupplierPartner: true, report: "historical" }))).toBe("supplier-partner");
    expect(erpOtwSource(context({ isSupplierPartner: true, report: "excel" }))).toBe("formal-offload-status");
    expect(erpOtwSource(context({ ledgerStock: true }))).toBe("ledger");
  });

  it("skips the database for ledger-owned goods and live supplier-partner goods", async () => {
    expect(await readErpNetPositionOtw(context({ ledgerStock: true }))).toEqual({ value: 0, source: "ledger" });
    expect(await readErpNetPositionOtw(context({ isSupplierPartner: true }))).toEqual({
      value: 0,
      source: "supplier-partner",
    });
    expect(harness.select).not.toHaveBeenCalled();
    expect(harness.cutoverExecute).not.toHaveBeenCalled();
  });

  it("shares the status predicate for live and Excel, with company and date scope", async () => {
    harness.execute.mockResolvedValue([{ value: "25.50" }]);
    const live = await readErpNetPositionOtw(context());
    const projection = harness.select.mock.calls[0][0].value;
    expect(projection.parts.join("?")).toBe("COALESCE(SUM(COALESCE(?, ?)), 0)");
    expect(projection.values[0].values).toEqual(["grand_total"]);
    expect(projection.values[1].values).toEqual(["items_total"]);
    const first = harness.where.mock.calls[0][0];
    const excel = await readErpNetPositionOtw(context({ report: "excel" }));
    expect(excel).toEqual(live);
    expect(harness.where.mock.calls[1][0]).toEqual(first);
    expect(JSON.stringify(first)).toContain('"field":"company_id","value":17');
    expect(JSON.stringify(first)).toContain('"field":"import_date","value":"2026-11-01"');
    expect(JSON.stringify(first)).toContain("OFFLOADED");
    expect(live.value).toBe(25.5);
    // The cut-over read is scoped to the same company and as-of date.
    expect(harness.cutoverExecute).toHaveBeenCalledTimes(2);
    expect(harness.cutoverExecute.mock.calls[0][0].values).toEqual(expect.arrayContaining([17, "2026-11-01"]));
  });

  it("keeps historical date-basis selection explicit and rejects missing dates", async () => {
    harness.execute.mockResolvedValue([
      { grandTotal: "0.00", itemsTotal: "25.50" },
      { grandTotal: "1.25", itemsTotal: "9.00" },
    ]);
    expect(await readErpNetPositionOtw(context({ report: "historical" }))).toEqual({
      value: 1.25,
      source: "legacy-offload-date",
    });
    expect(JSON.stringify(harness.where.mock.calls[0][0])).not.toContain("OFFLOADED");
    await expect(readErpNetPositionOtw(context({ report: "historical", asOf: null }))).rejects.toThrow();
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { toMoney } from "../server/lib/money";
import { classifyNetPositionAccounts, type AccountLike } from "../server/netPositionHelper";
import { readRetailNetPositionStock } from "../server/services/retail/retailNetPositionStock";

const harness = vi.hoisted(() => ({
  ids: vi.fn(),
  stock: vi.fn(),
  today: vi.fn(),
}));

vi.mock("../server/db", () => ({ db: {} }));
vi.mock("../server/services/retail/planRetailInventoryOpeningTx", () => ({
  retailInventoryAccountIds: harness.ids,
  retailStockSubLedgerValue: harness.stock,
}));
vi.mock("../server/services/accounting/companyBusinessDate", () => ({
  companyBusinessDate: harness.today,
}));

const account = (id: number, code: string, name: string, accountType = "Asset"): AccountLike => ({
  id,
  code,
  name,
  accountType,
  openingBalance: "0",
  openingBalanceSide: "Dr",
});

const accounts = [
  account(1, "RETAIL-INVENTORY", "Retail Inventory Asset"),
  account(2, "CUSTOM", "Shop merchandise"),
  account(3, "CASH", "Cash", "Cash"),
  account(4, "SUPPLIER", "Supplier", "Supplier"),
];
const balances = new Map([
  [1, { debit: 20, credit: 0 }],
  [2, { debit: 6, credit: 0 }],
  [3, { debit: 10, credit: 0 }],
  [4, { debit: 0, credit: 26 }],
]);

describe("Retail net position stock valuation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    harness.ids.mockResolvedValue([2]);
    harness.stock.mockResolvedValue({ value: toMoney("26.00"), rows: 2, negativeRows: 0 });
    harness.today.mockResolvedValue("2026-11-27");
  });

  it("does not query Retail inventory in other company modes", async () => {
    expect(await readRetailNetPositionStock(7, "erp", null, accounts, balances)).toBeNull();
    expect(harness.ids).not.toHaveBeenCalled();
    expect(harness.stock).not.toHaveBeenCalled();
  });

  it("uses company-scoped stock at cost and excludes existing default and configured ledger accounts", async () => {
    const stock = await readRetailNetPositionStock(7, "retail", null, accounts, balances);
    expect(stock?.value).toBe(26);
    expect(stock?.accountIds).toEqual(new Set([1, 2]));
    expect(harness.ids).toHaveBeenCalledWith({}, 7);
    expect(harness.stock).toHaveBeenCalledWith({}, 7);
    const classified = classifyNetPositionAccounts(
      accounts.filter((a) => !stock?.accountIds.has(a.id)),
      balances
    );
    expect(classified.forUsTotal + (stock?.value ?? 0)).toBe(36);
    expect(classified.onUsTotal).toBe(26);
    expect(classified.forUsTotal + (stock?.value ?? 0) - classified.onUsTotal).toBe(10);
  });

  it("uses live stock when the selected date is the company business day", async () => {
    harness.stock.mockResolvedValue({ value: toMoney("13.125") });
    const stock = await readRetailNetPositionStock(7, "retail", "2026-11-27", accounts, balances);
    expect(stock?.value).toBe(13.13);
  });

  it("uses dated ledger balances instead of copying current stock to a historical date", async () => {
    harness.stock.mockResolvedValue({ value: toMoney("999") });
    const earlier = new Map([
      [1, { debit: 5, credit: 0 }],
      [2, { debit: 3, credit: 1 }],
    ]);
    const stock = await readRetailNetPositionStock(7, "retail", "2026-11-26", accounts, earlier);
    expect(stock?.value).toBe(7);
    expect(harness.stock).not.toHaveBeenCalled();
  });

  it("keeps zero stock at zero even if the inventory ledger is stale", async () => {
    harness.stock.mockResolvedValue({ value: toMoney(0) });
    expect((await readRetailNetPositionStock(7, "retail", null, accounts, balances))?.value).toBe(0);
  });
});

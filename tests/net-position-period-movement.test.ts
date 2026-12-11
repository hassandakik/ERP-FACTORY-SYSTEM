import { describe, expect, it } from "vitest";
import { differencePositionAccounts, differencePositionMoney, precedingPositionDay } from "../shared/netPositionPeriodMovement";

const account = (value: number, id: number, name = "Supplier") => ({ partyKind: "supplier", partyId: id, code: "", category: "Supplier", name, value });
describe("canonical ERP period movement", () => {
  it("matches party identity, adds duplicate rows, and includes closed balances", () => {
    const opening = [account(100, 1), account(40, 2), account(20, 1)];
    const closing = [account(150, 1, "Renamed supplier"), account(5, 3)];
    const result = differencePositionAccounts(closing, opening);
    expect(result.map(r => [r.partyId, r.value])).toEqual([[1, 30], [3, 5], [2, -40]]);
    expect(result.reduce((total, r) => total + r.value, 0)).toBe(-5);
  });
  it("uses exact cent subtraction and the day before the selected period", () => {
    expect(differencePositionMoney(100.10, 100.01)).toBe(0.09);
    expect(precedingPositionDay("2026-12-09")).toBe("2026-12-08");
    expect(precedingPositionDay("2026-01-01")).toBe("2025-12-31");
    expect(() => precedingPositionDay("2026-02-30")).toThrow();
  });
});

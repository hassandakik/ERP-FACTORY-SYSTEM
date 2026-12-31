import { describe, expect, it } from "vitest";
import {
  PREPAID_EXPENSE_ACCOUNT,
  defaultGeneralPrepaidAccountId,
} from "../server/services/accounting/system-accounts/prepaidExpenseSystemAccount";

const asset = { accountType: "Asset", subType: "Current Asset" };
describe("default general prepaid expense account", () => {
  it("is required, a current asset and not an expense or liability", () => {
    expect(PREPAID_EXPENSE_ACCOUNT).toMatchObject({ required: true, accountType: "Asset", subType: "Current Asset" });
  });
  it("reuses an eligible legacy account and excludes supplier-partner reserves", () => {
    const reserve = { ...asset, id: 1, code: "SP-PREEXP", subType: "sp_prepaid_expenses", name: "Prepaid Expenses" };
    const general = { ...asset, id: 2, code: "PPE-OLD", name: "prepaid expenses" };
    expect(defaultGeneralPrepaidAccountId([reserve])).toBeNull();
    expect(defaultGeneralPrepaidAccountId([reserve, general])).toBe(2);
  });
  it("prefers the system code and leaves ambiguous legacy accounts unselected", () => {
    const legacy = { ...asset, id: 1, code: "PPE-OLD", name: "Prepaid Expenses" };
    const other = { ...legacy, id: 2, code: "PPE-OLD2" };
    expect(defaultGeneralPrepaidAccountId([legacy, other])).toBeNull();
    expect(
      defaultGeneralPrepaidAccountId([
        legacy,
        other,
        { ...asset, id: 3, code: PREPAID_EXPENSE_ACCOUNT.code, name: PREPAID_EXPENSE_ACCOUNT.name },
      ])
    ).toBe(3);
  });
});

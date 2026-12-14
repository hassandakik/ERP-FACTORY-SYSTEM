import { describe, expect, it } from "vitest";
import {
  PROPERTIES_RENT_CASH_CODE,
  isPropertiesReceiptAccountType,
  isRentalAccountPickerTypeAllowed,
  propertiesRentCashboxSetupValues,
  shouldRunRentalAutoTransfer,
} from "../server/services/rental/rentalCashboxPolicy";

describe("Properties rent cashbox policy", () => {
  it("keeps Properties receipts local while retaining ERP and Factory auto-transfer behavior", () => {
    expect(shouldRunRentalAutoTransfer("PROPERTIES")).toBe(false);
    expect(shouldRunRentalAutoTransfer("ERP")).toBe(true);
    expect(shouldRunRentalAutoTransfer("FACTORY")).toBe(true);
  });

  it("builds a zero-opening cashbox for the selected company without migrating old balances", () => {
    const first = propertiesRentCashboxSetupValues(41);
    const second = propertiesRentCashboxSetupValues(42);

    expect(first).toEqual({
      companyId: 41,
      code: PROPERTIES_RENT_CASH_CODE,
      name: "Properties Rent Cashbox",
      accountType: "Cash",
      subType: "Current Asset",
      openingBalance: "0",
      active: true,
      isHidden: false,
    });
    expect(second.companyId).toBe(42);
    expect(second.code).toBe(first.code);
    expect(second.openingBalance).toBe("0");
  });

  it("keeps the default Properties cashbox picker limited to cash, bank and asset accounts", () => {
    for (const type of ["Cash", "Bank", "Asset"]) {
      expect(isPropertiesReceiptAccountType(type)).toBe(true);
    }
    for (const type of ["Liability", "Income", "Expense", "Equity", ""]) {
      expect(isPropertiesReceiptAccountType(type)).toBe(false);
    }
  });
  it("allows every account type specifically for Properties rent payments", () => {
    for (const type of ["Cash", "Bank", "Asset", "Liability", "Income", "Expense", "Equity", "Accounts Receivable", "Accounts Payable"]) {
      expect(isRentalAccountPickerTypeAllowed("PROPERTIES", "rent-payment", type)).toBe(true);
      expect(isRentalAccountPickerTypeAllowed("PROPERTIES", undefined, type)).toBe(isPropertiesReceiptAccountType(type));
      expect(isRentalAccountPickerTypeAllowed("ERP", undefined, type)).toBe(true);
      expect(isRentalAccountPickerTypeAllowed("FACTORY", undefined, type)).toBe(true);
    }
  });
});

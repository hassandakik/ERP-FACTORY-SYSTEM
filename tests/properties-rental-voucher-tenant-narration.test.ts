import { describe, expect, it } from "vitest";
import { appendRentalTenantName, replaceRentalWarehouseLabel, rentalGuaranteeContractId, rentalHistoricalContractId } from "../server/services/rental/rentalVoucherTenantDescription";

describe("Properties rental voucher tenant narration", () => {
  it("adds the tenant to rent receipts and payments", () => {
    expect(appendRentalTenantName("Rent paid - HMD LUBUMBASHI/LSHI #2 - 10/2027", "Hassan Dakik"))
      .toBe("Rent paid - HMD LUBUMBASHI/LSHI #2 - 10/2027 - Tenant: Hassan Dakik");
  });
  it("preserves an existing tenant label on repeated reads", () => {
    const narration = "Guarantee deposit - A/1 - Tenant: Acme";
    expect(appendRentalTenantName(narration, " acme ")).toBe(narration);
  });
  it("leaves unrelated vouchers unchanged without a tenant", () => {
    expect(appendRentalTenantName("Manual payment", null)).toBe("Manual payment");
    expect(appendRentalTenantName(null, null)).toBeNull();
  });
});

describe("Current property unit labels in historical rental vouchers", () => {
  it("replaces a renamed location and unit without changing the paid period or tenant", () => {
    expect(replaceRentalWarehouseLabel("Rent paid - HMD LUBUMBASHI/LSHI #2 - 10/2027 - Tenant: ALI EL ZEIN", "DES CIMITIERS LUBUMBASHI", "LSHI #2"))
      .toBe("Rent paid - DES CIMITIERS LUBUMBASHI/LSHI #2 - 10/2027 - Tenant: ALI EL ZEIN");
    expect(replaceRentalWarehouseLabel("Rent received - KOLWEZI/KOLWEZI A17 - 05/2026", "KOLWEZI", "KOLWEZI A1"))
      .toBe("Rent received - KOLWEZI/KOLWEZI A1 - 05/2026");
  });
  it("handles guarantees, preserving manual and missing-identity descriptions", () => {
    expect(replaceRentalWarehouseLabel("Guarantee moved to cash - KOLWEZI/KOLWEZI A16", "KOLWEZI", "KOLWEZI A2"))
      .toBe("Guarantee moved to cash - KOLWEZI/KOLWEZI A2");
    expect(replaceRentalWarehouseLabel("Manual payment - A/B", "X", "Y")).toBe("Manual payment - A/B");
    expect(replaceRentalWarehouseLabel("Rent paid - A/B - 10/2026", null, "Y")).toBe("Rent paid - A/B - 10/2026");
  });
  it("identifies legacy and new guarantee numbers", () => {
    expect(rentalGuaranteeContractId("GUAR-CASH-1777973919912-3vf43-5")).toBe(5);
    expect(rentalGuaranteeContractId("GUAR-1-43")).toBe(43);
    expect(rentalGuaranteeContractId("MANUAL-1-43")).toBeUndefined();
  });
  it("uses the verified intercompany journal identity, not the incorrect text or another company", () => {
    expect(rentalHistoricalContractId(13, 8576, "RENT-IC-P-1780397207285-8wtjn-7")).toBe(7);
    expect(rentalHistoricalContractId(13, 8585, "RENT-IC-P-1780397368580-ia8nl-2")).toBe(2);
    expect(rentalHistoricalContractId(1, 8576, "RENT-IC-P-1780397207285-8wtjn-7")).toBeUndefined();
    expect(rentalHistoricalContractId(13, 8576, "RENT-IC-P-1780397368580-ia8nl-2")).toBeUndefined();
  });
});

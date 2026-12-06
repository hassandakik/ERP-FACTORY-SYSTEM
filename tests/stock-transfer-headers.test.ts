import { describe, expect, it } from "vitest";
import { stockTransferContract, stockTransferFields, stockTransferValues } from "@shared/stockTransferHeaders";

describe("stock transfer header contract", () => {
  it("accepts only the displayed scalar directory fields", () => {
    expect(stockTransferFields).toEqual(["voucher", "date", "from", "to", "items", "total", "status", "notes"]);
    expect(
      stockTransferContract.parse(
        JSON.stringify({
          filters: { status: { mode: "include", values: ["Pending"] } },
          conditions: { total: { operator: "lte", value: "0" } },
          sort: { field: "date", direction: "desc" },
        })
      )
    ).not.toBeNull();
    expect(
      stockTransferContract.parse(JSON.stringify({ filters: {}, sort: { field: "cost", direction: "desc" } }))
    ).toBeNull();
  });

  it("uses the same values displayed by the directory", () => {
    const transfer = {
      voucherNumber: "TRANSFER-101",
      voucherDate: "2026-12-01T09:00:00Z",
      sourceLocationName: "Warehouse",
      destinationLocationName: "Shop",
      stockItemNames: ["Rice", "Oil"],
      totalAmount: 0,
      inventoryApplied: false,
      notes: null,
    };

    expect(stockTransferValues.date(transfer)).toBe("2026-12-01");
    expect(stockTransferValues.items(transfer)).toBe("Rice, Oil");
    expect(stockTransferValues.total(transfer)).toBe("0");
    expect(stockTransferValues.status(transfer)).toBe("Pending");
    expect(stockTransferValues.notes(transfer)).toBeNull();
  });
});

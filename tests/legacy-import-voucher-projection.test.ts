import { describe, expect, it } from "vitest";
import { projectLegacyImportVouchers } from "../server/services/intercompany/daybook-legacy-import-consolidation/legacyImportVoucherProjection";

const v = (id: number, description: string, companyId = 7) => ({
  _type: "voucher",
  data: { id, companyId, description },
});

describe("legacy container import daybook projection", () => {
  it("shows one Purchase with container - supplier - destination and hides the internal vouchers", () => {
    const items = [
      v(1, "Original supplier PO X - MRKU1"),
      v(2, "At-cost container resale to 8 - MRKU1"),
      v(3, "At-cost goods transferred out - MRKU1"),
      v(4, "Other"),
    ];
    const out = projectLegacyImportVouchers(items, 7, [
      {
        purchaseVoucherIds: [1],
        hiddenVoucherIds: [2, 3],
        containerNumber: "MRKU1",
        supplierCode: "EUROGULF",
        destinationName: "Kinshasa",
      },
    ]) as ReturnType<typeof v>[];
    expect(out.map((i) => i.data.id)).toEqual([1, 4]);
    expect(out[0].data.description).toBe("MRKU1 - EUROGULF - Kinshasa");
  });

  it("leaves other companies' rows untouched", () => {
    const items = [v(2, "At-cost container resale", 9)];
    expect(
      projectLegacyImportVouchers(items, 7, [
        {
          purchaseVoucherIds: [1],
          hiddenVoucherIds: [2],
          containerNumber: "C",
          supplierCode: "S",
          destinationName: "D",
        },
      ])
    ).toEqual(items);
  });
});

import {
  deletionVoucherIds,
  effectiveImportPayload,
} from "../server/services/intercompany/linked-trade-physical-delete/linkedTradePhysicalDeleteHelpers";

describe("consolidated legacy import evidence", () => {
  it("uses the single consolidated Purchase voucher instead of the removed Sales/Journal vouchers", () => {
    const imported = {
      originalSupplierVoucherIds: [200, 201],
      sourceSaleVoucherId: 202,
      sourceCostVoucherId: 203,
      destinationVoucherId: 210,
    };
    const consolidated = { sourcePurchaseVoucherId: 200, originalSupplierVoucherIds: [200] };
    expect(deletionVoucherIds(effectiveImportPayload(imported, consolidated))).toEqual([200, 210]);
    expect(deletionVoucherIds(effectiveImportPayload(imported, undefined))).toEqual([200, 201, 202, 203, 210]);
  });
});

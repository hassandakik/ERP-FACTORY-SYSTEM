import { describe, expect, it, vi } from "vitest";
import { collectCompleteDaybookRows } from "@/lib/completeErpDaybookRows";
import type { DaybookRow } from "@/pages/daybook/types";

const voucher = (id: number): DaybookRow => ({
  _type: "voucher",
  data: {
    id,
    voucherNumber: `V-${id}`,
    voucherType: "Receipt",
    voucherDate: "2026-12-06",
    description: null,
    totalAmount: "1",
    optional: false,
    createdAt: "2026-12-06T00:00:00Z",
  },
});

describe("complete ERP/Properties Daybook rows", () => {
  it("collects off-page vouchers and offloads in exact server order", async () => {
    const rows = Array.from({ length: 512 }, (_, index) => voucher(index + 1));
    rows.push({
      _type: "offload",
      data: {
        id: 9,
        containerId: 1,
        containerNumber: "LATE-009",
        locationId: 1,
        locationName: "Depot",
        duties: "0",
        officeCharges: "0",
        transferCharges: "0",
        transportFees: "0",
        totalCharges: "0",
        totalBales: "1",
        additionalCostPerBale: "0",
        offloadedAt: "2026-12-06T12:00:00Z",
        itemsTotal: "25",
      },
    });
    const load = vi.fn(async (page: number) => ({
      items: rows.slice((page - 1) * 250, page * 250),
      total: 513,
      totalPages: 3,
    }));
    const result = await collectCompleteDaybookRows(load);
    expect(result).toEqual(rows);
    expect(result.at(-1)).toMatchObject({ _type: "offload", data: { containerNumber: "LATE-009" } });
    expect(load).toHaveBeenCalledTimes(3);
  });

  it("refuses incomplete and duplicate histories", async () => {
    await expect(
      collectCompleteDaybookRows(async () => ({ items: [voucher(1)], total: 2, totalPages: 1 }))
    ).rejects.toThrow("Incomplete");
    await expect(
      collectCompleteDaybookRows(async () => ({ items: [voucher(1), voucher(1)], total: 2, totalPages: 1 }))
    ).rejects.toThrow("duplicate");
  });
});

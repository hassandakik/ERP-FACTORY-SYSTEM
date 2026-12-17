// Prepared-page fixtures served by scripts/verify-offline-normal-route-browser.mjs.

export function daybookPagesFixture(url) {
  const revision = "a".repeat(64);
  const selectedDate = url.searchParams.get("startDate") || "2026-12-11";
  const items = Array.from({ length: 101 }, (_, index) => ({
    _type: "voucher",
    data: {
      id: index + 1,
      voucherNumber: index === 100 ? "PREPARED-DAYBOOK-PAGE-2" : `PREPARED-${index + 1}`,
      voucherDate: selectedDate,
      voucherType: "Receipt",
      description: index === 100 ? "Prepared later page" : "Prepared fixture",
      optional: false,
      totalAmount: String(index + 1),
      currency: "USD",
      locationName: "Lusaka Warehouse",
    },
  }));
  return ({ basisVersion: "offline-daybook-pages-v1", companyId: 7,
    capturedAt: "2026-12-11T12:00:00.000Z", revision, complete: true,
    pages: [
      { page: 1, limit: 100, total: 101, totalPages: 2, summary: null, revision, items: items.slice(0, 100) },
      { page: 2, limit: 100, total: 101, totalPages: 2, summary: null, revision, items: items.slice(100) },
    ] });
}

export function inventoryPagesFixture(prepareGeneration) {
  const suffix = prepareGeneration >= 3 ? "B" : "A";
  const revision = `inventory-prepared-${suffix}`;
  const data = Array.from({ length: 101 }, (_, index) => ({
    inventoryId: 3000 + index,
    locationId: 61,
    locationName: "Prepared Warehouse",
    stockItemId: 4000 + index,
    stockItemCode: index === 100 ? `PREPARED-INVENTORY-PAGE-2-${suffix}` : `PREPARED-INVENTORY-${suffix}-${index + 1}`,
    stockItemName: index === 100 ? `Prepared inventory later page ${suffix}` : `Prepared inventory ${suffix} ${index + 1}`,
    stockItemUom: "EA",
    quantity: String(index + 1),
    stockGroupId: 91,
    stockGroupName: `Prepared inventory group ${suffix}`,
    categoryName: null,
  }));
  return ({
    basisVersion: "offline-inventory-pages-v1", companyId: 7, capturedAt: "2026-12-11T12:00:00.000Z",
    revision, complete: true, filters: { locationId: null, stockGroupId: null, search: null, pageSize: 100 }, total: 101,
    pages: [
      { page: 1, pageSize: 100, total: 101, totalPages: 2, revision, data: data.slice(0, 100) },
      { page: 2, pageSize: 100, total: 101, totalPages: 2, revision, data: data.slice(100) },
    ],
  });
}

export function stockItemPagesFixture(url) {
  const revision = "b".repeat(64);
  const data = Array.from({ length: 101 }, (_, index) => ({
    id: 1000 + index,
    code: index === 100 ? "PREPARED-STOCK-PAGE-2" : `PREPARED-STOCK-${index + 1}`,
    name: index === 100 ? "Prepared stock later page" : `Prepared stock ${index + 1}`,
    uom: "EA",
    active: true,
  }));
  return ({ basisVersion: "offline-stock-items-pages-v1", companyId: 7,
    capturedAt: "2026-12-11T12:00:00.000Z", revision, complete: true,
    pages: [
      { page: 1, pageSize: 100, total: 101, totalPages: 2, revision, data: data.slice(0, 100) },
      { page: 2, pageSize: 100, total: 101, totalPages: 2, revision, data: data.slice(100) },
    ] });
}

export function salesDetailPagesFixture(url) {
  const revision = "c".repeat(64);
  const rows = Array.from({ length: 101 }, (_, index) => ({
    id: 2000 + index,
    activityDate: "2026-12-11",
    locationName: "Lusaka Warehouse",
    stockItemName: index === 100 ? "PREPARED-SALES-DETAIL-PAGE-2" : `Prepared sales detail ${index + 1}`,
    quantity: index + 1,
    totalValue: index === 100 ? 501 : index + 10,
    voucherNumber: "SECRET-VOUCHER",
  }));
  const page = (number, kind) => ({ page: number, limit: 100, total: 101, totalPages: 2, truncated: false,
    rows: rows.slice((number - 1) * 100, number * 100).map((row) => kind === "out" ? { ...row, totalSales: row.totalValue, totalValue: undefined } : row) });
  return ({
    basisVersion: "offline-sales-detail-pages-v1", companyId: 7, capturedAt: "2026-12-11T12:00:00.000Z",
    revision, complete: true,
    scope: { startDate: "2026-12-11", endDate: "2026-12-11", locationIds: [], stockGroupIds: [], search: "", pageSize: 100 },
    base: { generatedAt: "2026-12-11T12:00:00.000Z", period: { startDate: "2026-12-11", endDate: "2026-12-11" }, filters: {}, summary: {}, adjustments: { rows: [], total: 0, page: 1, limit: 100, totalPages: 1, truncated: false } },
    stockInPages: [page(1, "in"), page(2, "in")], stockOutPages: [page(1, "out"), page(2, "out")],
  });
}

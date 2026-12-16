import { render, screen } from "@testing-library/react";
import { sanitizeOfflineSnapshotBody } from "@/lib/offline/sanitizeOfflineSnapshot";
import { OfflineSupplierProfit } from "@/pages/OfflineSupplierProfit";

const report = {
  basisVersion: "supplier-profit-reconciliation-v1",
  companyId: 7,
  capturedAt: "2026-12-11T09:00:00Z",
  complete: true,
  detailsTruncated: false,
  itemsTruncated: false,
  supplier: { id: 2, name: "Supplier A", phone: "secret" },
  groupId: null,
  dateRange: { from: "2026-12-01", to: "2026-12-11" },
  grouping: "daily",
  totals: { salesRevenue: 100, recordedCogs: 70, salesReportProfit: 30 },
  periods: [],
  items: [{ id: 4, code: "A", name: "Item", rawVoucher: "secret" }],
  saleDetails: [{ voucher: "secret" }],
  warnings: [],
};

it("persists and renders only one complete minimized supplier report", () => {
  const label = "/api/supplier-profit-reconciliation/report?supplierId=2&startDate=2026-12-01&endDate=2026-12-11";
  const body = sanitizeOfflineSnapshotBody(label, JSON.stringify(report), 7);
  expect(body).not.toMatch(/phone|rawVoucher|saleDetails|secret/);
  render(<OfflineSupplierProfit companyId={7} now={1000} reads={[{ label, body, cachedAt: 900, expiresAt: 2000 }]} />);
  expect(screen.getByText(/Supplier A/)).toBeInTheDocument();
  expect(screen.getByText("$30.00")).toBeInTheDocument();
});

it("rejects truncated and cross-company reports", () => {
  expect(() =>
    sanitizeOfflineSnapshotBody(
      "/api/supplier-profit-reconciliation/report?supplierId=2",
      JSON.stringify({ ...report, detailsTruncated: true, complete: false }),
      7
    )
  ).toThrow("OFFLINE_SUPPLIER_PROFIT_INCOMPLETE");
  expect(() =>
    sanitizeOfflineSnapshotBody("/api/supplier-profit-reconciliation/report?supplierId=2", JSON.stringify(report), 8)
  ).toThrow("OFFLINE_SUPPLIER_PROFIT_INCOMPLETE");
});

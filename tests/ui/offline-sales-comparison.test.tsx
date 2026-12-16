import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { sanitizeOfflineSnapshotBody } from "@/lib/offline/sanitizeOfflineSnapshot";
import { OfflineSalesComparison } from "@/pages/OfflineSalesComparison";

const label =
  "/api/dashboard/sales-report-comparison?startDate=2026-01-01&endDate=2026-12-11&companyFilter=A%2CB&offlineScope=exact-v1";
const response = {
  basisVersion: "sales-comparison-exact-v1",
  companyIds: [1, 2],
  companyCodes: ["A", "B"],
  companies: [
    { id: 1, code: "A", name: "Alpha", secret: "drop" },
    { id: 2, code: "B", name: "Beta" },
  ],
  startDate: "2026-01-01",
  endDate: "2026-12-11",
  capturedAt: "2026-12-11T12:00:00.000Z",
  complete: true,
  rows: [
    {
      stockItemId: 4,
      stockItemCode: "SKU",
      stockItemName: "Shirt",
      stockGroupName: "Clothes",
      quantity: "2",
      totalSales: "20",
      costProfit: "7",
      companyId: 1,
      companyCode: "A",
      companyName: "Alpha",
      voucherNumber: "must-drop",
    },
  ],
};

it("minimizes and renders one exact multi-company comparison", () => {
  const body = sanitizeOfflineSnapshotBody(label, JSON.stringify(response), 1);
  expect(body).not.toMatch(/secret|voucherNumber|must-drop/);
  render(<OfflineSalesComparison reads={[{ label, body, cachedAt: 1, expiresAt: 2_000 }]} now={1_000} />);
  expect(screen.getByText(/Alpha · Beta/)).toBeInTheDocument();
  expect(screen.getByText("Shirt")).toBeInTheDocument();
  expect(screen.getByText(/Reconnect to refresh access/)).toBeInTheDocument();
});

it("rejects partial, mismatched, unsupported and stale representations", () => {
  expect(() => sanitizeOfflineSnapshotBody(label, JSON.stringify({ ...response, companyCodes: ["A"] }), 1)).toThrow(
    "OFFLINE_SALES_COMPARISON_INCOMPLETE"
  );
  expect(() =>
    sanitizeOfflineSnapshotBody(
      label,
      JSON.stringify({ ...response, rows: [{ ...response.rows[0], companyCode: "C" }] }),
      1
    )
  ).toThrow("OFFLINE_SALES_COMPARISON_INCOMPLETE");
  expect(() => sanitizeOfflineSnapshotBody(label.replace("exact-v1", "other"), JSON.stringify(response), 1)).toThrow(
    "OFFLINE_SALES_COMPARISON_SCOPE"
  );
  expect(() => sanitizeOfflineSnapshotBody(label, JSON.stringify({ ...response, basisVersion: "old" }), 1)).toThrow(
    "OFFLINE_SALES_COMPARISON_INCOMPLETE"
  );
});

it("does not unlock an expired comparison", () => {
  const body = sanitizeOfflineSnapshotBody(label, JSON.stringify(response), 1);
  render(<OfflineSalesComparison reads={[{ label, body, cachedAt: 1, expiresAt: 999 }]} now={1_000} />);
  expect(screen.getByText(/No exact authorized Sales Comparison/)).toBeInTheDocument();
});

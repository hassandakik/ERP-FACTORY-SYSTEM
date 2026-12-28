/**
 * All Factory Containers report: header rules over the complete company
 * container list. Goods value is never a filter option, and the count, weight
 * and per-currency totals follow the visible containers.
 */
import React from "react";
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { FactoryAllContainersReport } from "@/pages/analyticslegacy/components/FactoryAllContainersReport";
import { renderPage } from "./pageHarness";

function container(id: number, supplierName: string, status: string, totalKg: string, currencyCode = "USD") {
  return {
    id,
    companyId: 2,
    containerNumber: "CONT-" + id,
    supplierId: supplierName === "Alpha" ? 1 : 2,
    supplierName,
    status,
    origin: null,
    arrivalDate: "2026-11-0" + id,
    createdAt: "2026-10-01T00:00:00.000Z",
    totalKg,
    actualReceivedKg: null,
    ratePerKg: null,
    finalPayableAmount: "1000",
    currencyCode,
  };
}

const CONTAINERS = [
  container(1, "Alpha", "PENDING", "1000"),
  container(2, "Alpha", "OFFLOADED", "2000"),
  container(3, "Beta", "PENDING", "500", "EUR"),
];

describe("All Factory Containers column filters", () => {
  it("filters by status without offering goods value and recomputes the visible totals", async () => {
    const page = renderPage(<FactoryAllContainersReport />, {
      appMode: "factory",
      api: (api) => api.get("/api/factory/containers", CONTAINERS),
    });
    await screen.findByTestId("factory-report-container-1");
    expect(screen.queryByTestId("factory-all-containers-desktop-goodsValue")).toBeNull();
    expect(screen.queryByTestId("factory-all-containers-filters-toggle")).toBeNull();
    for (const field of ["container", "supplier", "status", "totalKg"]) {
      expect(screen.getByTestId(`factory-all-containers-desktop-${field}`).closest("th")).toBeInTheDocument();
    }
    expect(screen.getByText("3 of 3 containers")).toBeInTheDocument();

    await page.user.click(screen.getByTestId("factory-all-containers-desktop-status"));
    const picker = await screen.findByRole("dialog", { name: "Status column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(await within(picker).findByRole("checkbox", { name: "OTW" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));

    expect(screen.queryByTestId("factory-report-container-2")).toBeNull();
    expect(screen.getByTestId("factory-report-container-1")).toBeInTheDocument();
    expect(screen.getByTestId("factory-report-container-3")).toBeInTheDocument();
    expect(screen.getByText("2 of 3 containers")).toBeInTheDocument();
    expect(screen.getByText("1,500 kg")).toBeInTheDocument();
    // Currencies stay separate in the visible totals.
    expect(screen.getAllByText("USD 1,000").length).toBeGreaterThan(0);
    expect(screen.getAllByText("EUR 1,000").length).toBeGreaterThan(0);
    expect(page.writes()).toEqual([]);
  });
});

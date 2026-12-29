/**
 * ERP container cost report: header rules over the complete
 * `/api/reports/containers` response. Grand Total, Offloading & Extras and
 * Total Container Cost are never filter options; supplier groups, subtotals
 * and totals follow the visible containers, as they follow the supplier picker.
 */
import React from "react";
import { act, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ContainerCostReport } from "@/pages/analyticslegacy/components/ContainerCostReport";
import type { ReportContainer } from "@/pages/analyticslegacy/types";
import { renderPage } from "./pageHarness";
import { emulateViewport } from "./viewport";

function container(id: number, supplierId: number, supplierName: string, companyName: string, cost: string) {
  return {
    id,
    containerNumber: "CONT-" + id,
    supplierId,
    supplierName,
    status: "OFFLOADED",
    importDate: "2026-10-0" + id,
    offloadDate: "2026-11-0" + id,
    itemsTotal: cost,
    chargesTotal: "0.00",
    grandTotal: cost,
    offloadingCharges: "10.00",
    chargeBreakdown: {
      duties: "10.00",
      officeCharges: "0.00",
      transportFees: "0.00",
      transferCharges: "0.00",
      additionalCharges: "0.00",
    },
    totalContainerCost: (Number(cost) + 10).toFixed(2),
    companyId: companyName === "Main Co" ? 1 : 2,
    companyName,
  } satisfies ReportContainer;
}

const CONTAINERS = [
  container(1, 1, "Alpha", "Main Co", "100.00"),
  container(2, 31, " ALPHA  ", "Second Co", "200.00"),
  container(3, 2, "Beta", "Main Co", "400.00"),
];

const formatAmount = (value: string | number | null | undefined) => "$" + Number(value ?? 0).toFixed(2);

function renderReport(allCompanies = "all", supplierKeys: string[] = []) {
  return renderPage(
    <ContainerCostReport
      containers={CONTAINERS}
      supplierKeys={supplierKeys}
      status="Offloaded"
      allCompanies={allCompanies}
      scope="test"
      formatAmount={formatAmount}
    />
  );
}

async function keepOnly(
  page: ReturnType<typeof renderPage>,
  field: string,
  label: string,
  value: string,
  surface = "desktop"
) {
  await page.user.click(screen.getByTestId(`container-cost-report-${surface}-${field}`));
  const picker = await screen.findByRole("dialog", { name: `${label} column filter` });
  await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
  await page.user.click(await within(picker).findByRole("checkbox", { name: value }));
  await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
}

describe("ERP container cost report column filters", () => {
  it("combines transferred and local supplier accounts in one subtotal", async () => {
    renderReport("all", ["name:alpha"]);
    expect(await screen.findByText(/Alpha — 2 containers/)).toBeInTheDocument();
    expect(screen.getByText("CONT-1")).toBeInTheDocument();
    expect(screen.getByText("CONT-2")).toBeInTheDocument();
    expect(screen.queryByText("CONT-3")).toBeNull();
    expect(within(screen.getByTestId("container-report-cost-summary")).getByText("$300.00")).toBeInTheDocument();
  });

  it("filters by company without offering cost facets; groups and totals follow the visible containers", async () => {
    const page = renderReport();
    expect(await screen.findByText("CONT-2")).toBeInTheDocument();
    for (const field of ["grandTotal", "offloadingCharges", "totalContainerCost", "cost", "amount"]) {
      expect(screen.queryByTestId(`container-cost-report-desktop-${field}`)).toBeNull();
    }
    expect(screen.queryByTestId("container-cost-report-filters")).not.toBeInTheDocument();
    for (const field of ["container", "supplier", "company", "status", "date"]) {
      expect(screen.getByTestId(`container-cost-report-desktop-${field}`).closest("th")).toBeInTheDocument();
      expect(screen.queryByTestId(`container-cost-report-mobile-${field}`)).not.toBeInTheDocument();
    }
    expect(screen.getByTestId("container-cost-report-desktop-date")).toHaveTextContent("Offload Date");
    expect(screen.getAllByText("TOTALS (3 containers)").length).toBeGreaterThan(0);

    await keepOnly(page, "company", "Company", "Main Co");

    expect(screen.queryByText("CONT-2")).toBeNull();
    expect(screen.getByText("CONT-1")).toBeInTheDocument();
    expect(screen.getByText("CONT-3")).toBeInTheDocument();
    expect(screen.getByTestId("container-cost-report-filtered")).toHaveTextContent(/2.*3/);
    expect(screen.getByText(/Alpha — 1 container$/)).toBeInTheDocument();
    expect(screen.getAllByText("TOTALS (2 containers)").length).toBeGreaterThan(0);
    // Purchase grand total of the visible containers: 100 + 400.
    expect(within(screen.getByTestId("container-report-cost-summary")).getByText("$500.00")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("uses the phone toolbar only on cards and preserves the filter when resized", async () => {
    const viewport = emulateViewport(390);
    const page = renderReport();
    expect(await screen.findByText("CONT-2")).toBeInTheDocument();
    expect(screen.getByTestId("container-cost-report-filters")).toBeInTheDocument();
    expect(screen.queryByTestId("container-cost-report-desktop-company")).not.toBeInTheDocument();
    await keepOnly(page, "company", "Company", "Main Co", "mobile");
    expect(screen.queryByText("CONT-2")).not.toBeInTheDocument();
    expect(within(screen.getByTestId("container-report-cost-summary")).getByText("$500.00")).toBeInTheDocument();
    act(() => viewport.resize(1280));
    expect(screen.queryByTestId("container-cost-report-filters")).not.toBeInTheDocument();
    expect(screen.getByTestId("container-cost-report-desktop-company").closest("th")).toBeInTheDocument();
    expect(screen.queryByText("CONT-2")).not.toBeInTheDocument();
    await page.user.click(within(screen.getByTestId("container-cost-report-filtered")).getByRole("button"));
    expect(screen.getByText("CONT-2")).toBeInTheDocument();
  });

  it("keeps filters and reset available when no containers match", async () => {
    const page = renderReport();
    await page.user.click(await screen.findByTestId("container-cost-report-desktop-company"));
    const picker = await screen.findByRole("dialog", { name: "Company column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
    expect(screen.getByTestId("container-cost-report-no-matches")).toBeInTheDocument();
    expect(screen.getByTestId("container-cost-report-filters")).toContainElement(
      screen.getByTestId("container-cost-report-desktop-company")
    );
    await page.user.click(within(screen.getByTestId("container-cost-report-filtered")).getByRole("button"));
    expect(screen.getByText("CONT-2")).toBeInTheDocument();
    expect(screen.queryByTestId("container-cost-report-filters")).not.toBeInTheDocument();
  });

  it("runs after the supplier picker and offers no Company rule for a single company", async () => {
    const page = renderReport("1", ["name:alpha"]);
    expect(await screen.findByText("CONT-1")).toBeInTheDocument();
    expect(screen.queryByText("CONT-3")).toBeNull();
    expect(screen.queryByTestId("container-cost-report-desktop-company")).toBeNull();

    await keepOnly(page, "container", "Container #", "CONT-2");
    expect(screen.queryByText("CONT-1")).toBeNull();
    expect(screen.getByText("CONT-2")).toBeInTheDocument();
    expect(screen.getAllByText("TOTALS (1 containers)").length).toBeGreaterThan(0);
    expect(page.writes()).toEqual([]);
  });
});

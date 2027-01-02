/**
 * ERP Analytics → Container Report over a long period: only the layout on
 * screen is mounted, all its rows are mounted (each row carries a cost
 * breakdown popover), the supplier subtotals and the grand totals still cover
 * every container, and the last container stays reachable.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, within } from "@testing-library/react";
import { vi } from "vitest";
import Analytics from "@/pages/analytics/Analytics";
import { renderPage } from "../pageHarness";
import { DIRECT, INDIRECT } from "./analyticsPage";
import { emulateViewport } from "../viewport";

class OffscreenIntersectionObserver implements IntersectionObserver {
  readonly root = null;
  readonly rootMargin = "0px";
  readonly scrollMargin = "0px";
  readonly thresholds: readonly number[] = [];
  constructor(private callback: IntersectionObserverCallback) {}
  observe(target: Element) {
    this.callback(
      [
        {
          isIntersecting: target.hasAttribute("data-rendered"),
          target,
          boundingClientRect: { height: 0 },
        } as IntersectionObserverEntry,
      ],
      this
    );
  }
  unobserve = vi.fn();
  disconnect = vi.fn();
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

const N = 300;
const SUPPLIERS = 6;
const containers = Array.from({ length: N }, (_, i) => ({
  id: 1 + i,
  containerNumber: `CNT-${String(i + 1).padStart(3, "0")}`,
  supplierId: 1 + (i % SUPPLIERS),
  supplierName: `Supplier ${i % SUPPLIERS}`,
  status: "Offloaded",
  importDate: "2026-12-01",
  offloadDate: "2026-12-03",
  itemsTotal: "10000.00",
  chargesTotal: "500.25",
  grandTotal: "10500.25",
  offloadingCharges: String(200 + (i % 4) * 12.5),
  chargeBreakdown: {
    duties: "100",
    officeCharges: "50",
    transportFees: "50",
    transferCharges: "0",
    additionalCharges: "0",
  },
  totalContainerCost: String(10700.25 + (i % 4) * 12.5),
  companyId: 1,
  companyName: "Main",
}));
const total = (key: "grandTotal" | "offloadingCharges" | "totalContainerCost", rows = containers) =>
  rows.reduce((s, c) => s + parseFloat(c[key]), 0);
const usd = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const mountedContainers = () =>
  defined(document.body.textContent, "document.body.textContent").match(/CNT-\d{3}/g)?.length ?? 0;

beforeEach(() => vi.stubGlobal("IntersectionObserver", OffscreenIntersectionObserver));
afterEach(() => vi.unstubAllGlobals());

async function openContainerReport() {
  const page = renderPage(<Analytics />, {
    route: "/analytics",
    api: (api) => {
      api.get("/api/reports/net-profit-statement/direct-expenses", DIRECT);
      api.get("/api/reports/net-profit-statement/indirect-expenses", INDIRECT);
      api.get("/api/reports/containers", {
        containers,
        summary: {
          totalContainers: N,
          totalItemsTotal: N * 10000,
          totalChargesTotal: total("grandTotal") - N * 10000,
          totalGrandTotal: total("grandTotal"),
          totalOffloadingCharges: total("offloadingCharges"),
          totalContainerCost: total("totalContainerCost"),
        },
      });
    },
  });
  await page.user.click(await screen.findByTestId("tab-containers"));
  await screen.findByText(`TOTALS (${N} containers)`);
  return page;
}

describe("Analytics container report with 300 containers", () => {
  it("mounts every table row and keeps every subtotal and total", async () => {
    await openContainerReport();
    expect(mountedContainers()).toBe(N);
    expect(screen.getAllByText("CNT-001")).toHaveLength(1);

    const totals = defined(
      screen.getByText(`TOTALS (${N} containers)`).closest("tr"),
      "...ALS (${N} containers)`).closest('tr')"
    );
    expect(totals).toHaveTextContent(usd(total("grandTotal")));
    expect(totals).toHaveTextContent(usd(total("offloadingCharges")));
    expect(totals).toHaveTextContent(usd(total("totalContainerCost")));
    expect(screen.getByTestId("container-report-cost-summary")).toHaveTextContent(`Total Container Cost (${N})`);

    expect(screen.queryByRole("button", { name: /^(Show all \d+ rows|Show nearby rows)$/ })).toBeNull();
    expect(mountedContainers()).toBe(N);
    const lastRow = defined(screen.getByText(`CNT-${N}`).closest("tr"), "getByText(`CNT-${N}`).closest('tr')");
    expect(within(lastRow).getByText("Supplier 5")).toBeInTheDocument();
    const supplier5 = containers.filter((c) => c.supplierId === SUPPLIERS);
    const subtotal = defined(
      screen.getByText(`Supplier 5 — ${supplier5.length} containers`).closest("tr"),
      "...r5.length} containers`).closest('tr')"
    );
    expect(subtotal).toHaveTextContent(usd(total("totalContainerCost", supplier5)));
    expect(screen.queryByRole("button", { name: /^(Show all \d+ rows|Show nearby rows)$/ })).toBeNull();
  }, 60_000);

  it("mounts only the phone cards on a phone", async () => {
    emulateViewport(390);
    await openContainerReport();
    expect(document.querySelector("table [data-rendered]")).toBeNull();
    expect(mountedContainers()).toBe(N);
    expect(screen.queryByRole("button", { name: /^(Show all \d+ rows|Show nearby rows)$/ })).toBeNull();
    expect(mountedContainers()).toBe(N);
    expect(screen.queryByRole("button", { name: /^(Show all \d+ rows|Show nearby rows)$/ })).toBeNull();
  }, 60_000);
});

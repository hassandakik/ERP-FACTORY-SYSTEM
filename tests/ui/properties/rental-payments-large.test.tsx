/**
 * Rental Payments Log with a long payment history: every matching payment is rendered and included in totals and exports.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import PropertiesRentalPayments from "@/pages/properties/PropertiesRentalPayments";
import ErpRentalPayments from "@/pages/erp/ErpRentalPayments";
import * as erpReportExports from "@/erp-core/erpReportExports";
import { renderPage } from "../pageHarness";

const exported = vi.hoisted(() => ({ rows: [] as Array<Record<string, unknown>> }));
// A spy on the real export module (no vi.mock) captures the exported rows.
vi.spyOn(erpReportExports, "exportErpReportRowsExcel").mockImplementation(async ({ rows }) => {
  exported.rows = [...(rows as Array<Record<string, unknown>>)];
});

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

const COUNT = 1500;
const payments = Array.from({ length: COUNT }, (_, i) => ({
  id: 1 + i,
  paymentDate: `2026-${String((i % 12) + 1).padStart(2, "0")}-05`,
  amount: String(500 + (i % 7) * 25),
  forYear: 2026,
  forMonth: (i % 12) + 1,
  notes: null,
  contractId: 1 + (i % 60),
  unitId: 1 + (i % 60),
  currency: "USD",
  cashAccountId: 3,
  voucherId: 9000 + i,
  tenantName: `Tenant ${i % 60}`,
  unitNumber: `W-${i % 60}`,
  locationGroup: "North",
  sourceModule: "PROPERTIES",
}));
const sum = (rows: typeof payments) => rows.reduce((s, p) => s + Number(p.amount), 0);
const rowsMounted = () => document.querySelectorAll('[data-testid^="row-payment-"]').length;

beforeEach(() => {
  exported.rows = [];
  vi.stubGlobal("IntersectionObserver", OffscreenIntersectionObserver);
});
afterEach(() => vi.unstubAllGlobals());

function openPayments() {
  return renderPage(<PropertiesRentalPayments />, {
    api: (api) => api.get("/api/properties/rental/payments", payments),
  });
}

async function exportRows(page: ReturnType<typeof openPayments>, prefix: string) {
  await page.user.click(screen.getByRole("button", { name: /export/i }));
  await page.user.click(await screen.findByTestId(`export-${prefix}-payments-excel`));
}

const money = (n: number) => n.toLocaleString("en-US");

describe("Rental payments log with 1,500 payments", () => {
  it("mounts every row, totals every payment and exports them all (Properties)", async () => {
    const page = openPayments();
    await screen.findByTestId("row-payment-1");
    expect(rowsMounted()).toBe(COUNT);
    expect(screen.getByTestId("stat-prop-rental-total-payments")).toHaveTextContent(String(COUNT));

    await exportRows(page, "prop-rental");
    await waitFor(() => expect(exported.rows).toHaveLength(COUNT));

    expect(screen.queryByRole("button", { name: /^(Show all \d+ rows|Show nearby rows)$/ })).toBeNull();
    expect(rowsMounted()).toBe(COUNT);
    expect(screen.getByTestId(`row-payment-${COUNT}`)).toHaveTextContent("Tenant 59");
    expect(screen.queryByRole("button", { name: /^(Show all \d+ rows|Show nearby rows)$/ })).toBeNull();
  }, 60_000);

  it("narrows to a tenant and keeps the total and export to the matching payments", async () => {
    const page = openPayments();
    await screen.findByTestId("row-payment-1");
    // Pasted, so the 1,500 rows are filtered once instead of once per letter.
    await page.user.click(screen.getByTestId("input-prop-rental-payments-search"));
    await page.user.paste("Tenant 7");
    // "Tenant 7" would also match Tenant 70..79, but there are only 60 tenants.
    const matching = payments.filter((p) => p.tenantName === "Tenant 7");
    await waitFor(() => expect(rowsMounted()).toBe(matching.length));
    expect(screen.getByTestId("stat-prop-rental-total-payments")).toHaveTextContent(String(matching.length));
    expect(
      within(screen.getByTestId(`row-payment-${defined(matching.at(-1), "matching.at(-1)").id}`)).getByText("Tenant 7")
    ).toBeInTheDocument();

    await exportRows(page, "prop-rental");
    await waitFor(() => expect(exported.rows).toHaveLength(matching.length));
  }, 60_000);

  it("renders the complete ERP payments log and its footer totals every payment", async () => {
    const page = renderPage(<ErpRentalPayments />, {
      api: (api) => api.get("/api/erp/rental/payments", payments),
    });
    await screen.findByTestId("row-payment-1");
    expect(rowsMounted()).toBe(COUNT);
    expect(screen.getByTestId("footer-erp-rental-total-amount")).toHaveTextContent(money(sum(payments)));
    await exportRows(page, "erp-rental");
    await waitFor(() => expect(exported.rows).toHaveLength(COUNT));
    expect(screen.queryByRole("button", { name: /^(Show all \d+ rows|Show nearby rows)$/ })).toBeNull();
    expect(screen.getByTestId(`row-payment-${COUNT}`)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^(Show all \d+ rows|Show nearby rows)$/ })).toBeNull();
  }, 60_000);
});

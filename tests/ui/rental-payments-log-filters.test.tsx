/**
 * Rental Payments Log header rules (Properties, Factory and ERP share the
 * page): rules run over the complete company payment history, Amount is never
 * a filter option, and a header rule counts as a filter, so Hassan Properties
 * loses the full-history reconciliation copy while one is active.
 */
import React from "react";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Company } from "@/contexts/CompanyContext";
import type { PaymentRow } from "@/pages/properties/RentalPaymentsLog";
import RentalPaymentsLog from "@/pages/properties/RentalPaymentsLog";
import { renderPage } from "./pageHarness";

function payment(id: number, overrides: Partial<PaymentRow> = {}): PaymentRow {
  return {
    id,
    paymentDate: "2026-06-0" + id,
    amount: "100.00",
    forYear: 2026,
    forMonth: id,
    notes: null,
    contractId: id,
    unitId: id,
    currency: "USD",
    cashAccountId: 7,
    voucherId: 500 + id,
    tenantName: `Tenant ${id}`,
    unitNumber: `W-${id}`,
    locationGroup: "Warehouse",
    sourceModule: "PROPERTIES",
    postingStatus: "POSTED",
    ...overrides,
  };
}

const axe = { disableRules: ["empty-table-header"], reason: "icon-only payments actions column header" };

function renderLog(module: "PROPERTIES" | "ERP", company: Partial<Company>, apiBase: string, rows: PaymentRow[]) {
  return renderPage(<RentalPaymentsLog rentalModule={module} testIdPrefix="t" />, {
    company: { id: 4, code: "PC", name: "Properties Co", companyType: "properties", ...company },
    api: (fake) => fake.get(`${apiBase}/payments`, rows),
    axe,
  });
}

async function keepOnly(page: ReturnType<typeof renderPage>, field: string, label: string, value: string) {
  await page.user.click(screen.getByTestId(`t-payments-log-desktop-${field}`));
  const picker = await screen.findByRole("dialog", { name: `${label} column filter` });
  await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
  await page.user.click(await within(picker).findByRole("checkbox", { name: value }));
  await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
}

describe("rental payments log column filters", () => {
  it("ERP: filters by unit, offers no Amount rule and totals the visible receipts", async () => {
    const page = renderLog("ERP", { companyType: "erp", code: "ERP" }, "/api/erp/rental", [
      payment(1, { sourceModule: "ERP" }),
      payment(2, { sourceModule: "ERP", amount: "250.00" }),
    ]);
    await screen.findByTestId("row-payment-1");
    expect(screen.queryByTestId("t-payments-log-desktop-amount")).toBeNull();

    await keepOnly(page, "unit", "Unit", "W-2");

    expect(screen.queryByTestId("row-payment-1")).toBeNull();
    expect(screen.getByTestId("row-payment-2")).toBeInTheDocument();
    expect(screen.getByTestId("t-payments-log-filtered")).toHaveTextContent("Showing 1 of 2");
    expect(screen.getByTestId("stat-t-total-payments")).toHaveTextContent("1");
    expect(screen.getByTestId("footer-t-total-amount")).toHaveTextContent("250");
    expect(page.writes()).toEqual([]);
  });

  it("Hassan Properties: a header rule switches the copy from full history to visible results", async () => {
    const page = renderLog(
      "PROPERTIES",
      { id: 13, code: "HP", name: "HASSAN PROPERTIES", specialRules: { properties_rent_history: true } },
      "/api/properties/rental",
      [payment(1), payment(2)]
    );
    await screen.findByTestId("row-payment-1");
    expect(screen.getByText("Reconciled account balances (USD)")).toBeInTheDocument();

    await keepOnly(page, "tenant", "Client name", "Tenant 1");

    await waitFor(() => expect(screen.queryByTestId("row-payment-2")).toBeNull());
    expect(screen.getByText("Voucher-backed cash received (USD)")).toBeInTheDocument();
    fireEvent.pointerDown(screen.getByTestId("button-t-payments-export"), { button: 0, pointerType: "mouse" });
    expect(await screen.findByRole("menuitem", { name: /Copy Results/ })).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });
});

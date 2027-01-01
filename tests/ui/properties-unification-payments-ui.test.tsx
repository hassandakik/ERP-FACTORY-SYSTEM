/**
 * Behavioural replacements for the source-text checks that used to live in
 * tests/properties-unification-ui.test.ts:
 *  - "reuses one deletion dialog and does not retain unreachable reconciliation
 *    tabs" (page contains <RentalPaymentDeleteDialog, no <ConfirmDialog, no
 *    RECONCILIATION_VIEWS; hook has no effectiveView / setReconciliationView)
 *    -> the rendered Properties and ERP logs open exactly one "Delete this
 *    payment?" dialog with the module's deletion impact, confirming sends one
 *    DELETE; the page renders no tabs; the filters hook exposes no
 *    reconciliation view state.
 *  - "does not label ordinary Properties payment copies as full account
 *    reconciliations" (isFullHistory = isHassanProperties && noFilters, copy
 *    label/handler follow it) -> the export menu offers "Copy Full History"
 *    only for Hassan Properties with no filters; any other Properties company,
 *    or Hassan with a filter, gets "Copy Results", which copies the visible rows.
 *  - "preserves the premium Properties table and existing readonly record
 *    protection" (mayOfferRentalPaymentDelete,
 *    disabled={readOnly}) -> the premium page renders the
 *    shared table and read-only / ERP-sourced rows get a
 *    disabled "Read-only record" action while Properties rows can be deleted.
 */
import React from "react";
import { act, fireEvent, renderHook, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Company } from "@/contexts/CompanyContext";
import { renderPage } from "./pageHarness";
import type { FakeApi } from "./fakeApi";
import type { PaymentRow } from "@/pages/properties/RentalPaymentsLog";

import RentalPaymentsLog from "@/pages/properties/RentalPaymentsLog";
import { PropertiesPaymentsPremium } from "@/pages/properties/property-rental/components/PropertiesPaymentsPremium";
import { useRentalPaymentsFilters } from "@/hooks/rental/useRentalPaymentsFilters";

function payment(id: number, overrides: Partial<PaymentRow> = {}): PaymentRow {
  return {
    id,
    paymentDate: "2026-06-01",
    amount: "100.00",
    forYear: 2026,
    forMonth: 6,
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

function openMenu(trigger: HTMLElement) {
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: "mouse" });
}

const propertiesCompany: Partial<Company> = { id: 4, code: "PC", name: "Properties Co", companyType: "properties" };

function renderLogPage(module: "PROPERTIES" | "ERP", company: Partial<Company>, api: (api: FakeApi) => void) {
  return renderPage(<RentalPaymentsLog rentalModule={module} testIdPrefix="t" />, {
    company: { ...propertiesCompany, ...company },
    api,
    axe,
  });
}

// The row-actions column has an icon-only header cell; that known finding is
// outside what these tests cover.
const axe = { disableRules: ["empty-table-header"], reason: "icon-only payments actions column header" };

afterEach(() => vi.restoreAllMocks());

describe("rental payments log deletion", () => {
  it.each([
    ["PROPERTIES", "/api/properties/rental", "do not automatically transfer"],
    ["ERP", "/api/erp/rental", "Any linked inter-company transfer"],
  ] as const)("%s opens one shared deletion dialog and sends one DELETE", async (module, apiBase, impact) => {
    const company: Partial<Company> = module === "ERP" ? { companyType: "erp", code: "ERP" } : {};
    const { api } = renderLogPage(module, company, (fake) => {
      fake.get(`${apiBase}/payments`, [payment(1, { sourceModule: module })]);
      fake.delete(`${apiBase}/payments/:id`, { ok: true, deletedCount: 1 });
    });

    await screen.findByTestId("row-payment-1");
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(screen.queryAllByRole("tab")).toHaveLength(0);

    if (module === "PROPERTIES") {
      openMenu(screen.getByTestId("button-payment-menu-1"));
      fireEvent.click(await screen.findByTestId("button-delete-payment-1"));
    } else {
      fireEvent.click(screen.getByTestId("button-delete-payment-1"));
    }

    const dialog = await screen.findByRole("alertdialog");
    expect(screen.getAllByRole("alertdialog")).toHaveLength(1);
    expect(within(dialog).getByText("Delete this payment?")).toBeInTheDocument();
    expect(dialog).toHaveTextContent("Tenant 1");
    expect(dialog).toHaveTextContent(impact);

    fireEvent.click(within(dialog).getByTestId("button-confirm-delete-payment"));
    await waitFor(() => expect(api.callsTo("DELETE", `${apiBase}/payments/:id`)).toHaveLength(1));
    expect(api.callsTo("DELETE", `${apiBase}/payments/:id`)[0].path).toBe(`${apiBase}/payments/1`);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });

  it("keeps no reconciliation view state in the shared filters hook", () => {
    const { result } = renderHook(() => useRentalPaymentsFilters([payment(1)], true, 4));
    expect(result.current).not.toHaveProperty("effectiveView");
    expect(result.current).not.toHaveProperty("setReconciliationView");
    expect(result.current).not.toHaveProperty("reconciliationView");
  });
});

describe("Properties payment copy labelling", () => {
  async function copyOption() {
    openMenu(await screen.findByTestId("button-t-payments-export"));
    return screen.findByRole("menuitem", { name: /Copy (Full History|Results)/ });
  }

  async function renderLog(company: Partial<Company>, rows: PaymentRow[]) {
    const page = renderLogPage("PROPERTIES", company, (api) =>
      api.get("/api/properties/rental/payments", ({ query }) =>
        query.get("view") === "warehouse-balance-summary"
          ? { rentAndCashBalance: 38589500, depositBalance: 2510000 }
          : rows
      )
    );
    await screen.findByTestId("row-payment-1");
    return page;
  }

  it("labels the copy as full history only for Hassan Properties with no filters", async () => {
    await renderLog(
      { id: 13, code: "HP", name: "HASSAN PROPERTIES", specialRules: { properties_rent_history: true } },
      [payment(1), payment(2)]
    );
    expect(await copyOption()).toHaveTextContent("Copy Full History");
    expect(screen.getByTestId("button-properties-copy-reconciled-history")).toBeInTheDocument();
    expect(screen.getByText("Reconciled account balances (USD)")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("stat-prop-rental-total-amount")).toHaveTextContent("$410,995"));
  });

  it("uses ordinary result copy once Hassan Properties applies a filter", async () => {
    await renderLog(
      { id: 13, code: "HP", name: "HASSAN PROPERTIES", specialRules: { properties_rent_history: true } },
      [payment(1), payment(2)]
    );
    fireEvent.change(screen.getByTestId("input-prop-rental-payments-search"), { target: { value: "Tenant 1" } });
    await waitFor(() => expect(screen.queryByTestId("row-payment-2")).not.toBeInTheDocument());
    expect(await copyOption()).toHaveTextContent("Copy Results");
    expect(screen.queryByTestId("button-properties-copy-reconciled-history")).not.toBeInTheDocument();
    expect(screen.getByText("Voucher-backed cash received (USD)")).toBeInTheDocument();
  });

  it.each([
    ["another Properties company", { id: 4, code: "PC" }],
    ["a company reusing Hassan's id without its code", { id: 13, code: "XX" }],
  ])("labels %s copies as ordinary results and copies the visible rows", async (_label, overrides) => {
    await renderLog(overrides, [payment(1), payment(2)]);
    const option = await copyOption();
    expect(option).toHaveTextContent("Copy Results");
    expect(option).toHaveAttribute("data-testid", "button-properties-copy-payment-history");
    expect(screen.getByText("Voucher-backed cash received (USD)")).toBeInTheDocument();

    // renderPage's user-event session provides the clipboard the page writes to.
    const writeText = vi.spyOn(navigator.clipboard, "writeText");
    fireEvent.click(option);
    await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
    const copied = String(writeText.mock.calls[0][0]);
    expect(copied).toContain("Tenant 1");
    expect(copied).toContain("Tenant 2");
  });
});

describe("Properties premium payments table", () => {
  function renderPremium(onDelete?: (row: PaymentRow) => void) {
    const rows = [payment(1), payment(2, { readOnly: true, notes: "Guarantee" }), payment(3, { sourceModule: "ERP" })];
    return renderPage(
      <PropertiesPaymentsPremium
        payments={rows}
        totalRecords={rows.length}
        isLoading={false}
        isError={false}
        search=""
        onSearchChange={vi.fn()}
        period="all"
        onPeriodChange={vi.fn()}
        selectedUnit="all"
        onUnitChange={vi.fn()}
        selectedTenant="all"
        onTenantChange={vi.fn()}
        unitOptions={[]}
        tenantOptions={[]}
        totalAmount="$300.00"
        amountLabel="Voucher-backed cash received (USD)"
        onDelete={onDelete}
      />,
      { company: propertiesCompany, axe }
    );
  }

  it("renders the payments in the shared table, with a header that stays in view", () => {
    renderPremium(vi.fn());
    const shell = screen.getByTestId("properties-payments-premium");
    const table = within(shell).getByTestId("table-prop-rental-payments");
    expect(table).toHaveAttribute("data-data-table", "table");
    expect(table.querySelector("thead")).toHaveClass("sticky", "top-0");
    expect(table.closest("[data-table-scroll-region]")?.getAttribute("style")).toContain("max-height: 62vh");
  });

  it("disables deletion of read-only and non-Properties records", async () => {
    const onDelete = vi.fn();
    renderPremium(onDelete);

    for (const id of [2, 3]) {
      openMenu(screen.getByTestId(`button-payment-menu-${id}`));
      const item = await screen.findByTestId(`button-delete-payment-${id}`);
      expect(item).toHaveTextContent("Read-only record");
      expect(item).toHaveAttribute("data-disabled");
      expect(item).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(item);
      expect(onDelete).not.toHaveBeenCalled();
      fireEvent.keyDown(item, { key: "Escape" });
      await waitFor(() => expect(screen.queryByTestId(`button-delete-payment-${id}`)).not.toBeInTheDocument());
    }

    openMenu(screen.getByTestId("button-payment-menu-1"));
    const editable = await screen.findByTestId("button-delete-payment-1");
    expect(editable).toHaveTextContent("Delete payment");
    expect(editable).not.toHaveAttribute("data-disabled");
    act(() => fireEvent.click(editable));
    expect(onDelete).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }));
  });

  it("offers no row actions when the role may not change records", () => {
    renderPremium(undefined);
    expect(screen.getByTestId("row-payment-1")).toBeInTheDocument();
    expect(screen.queryByTestId("button-payment-menu-1")).not.toBeInTheDocument();
  });
});

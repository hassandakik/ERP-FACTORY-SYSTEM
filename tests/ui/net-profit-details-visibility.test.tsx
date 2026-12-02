/**
 * ERP Net Position details: the operating reconciliation card is shown only
 * when the effective role is Developer (the session's current role wins over
 * the company and user role), and the Partner Capital / Equity panel only for
 * supplier-partner companies.
 */
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ company: {} as Record<string, unknown> }));

vi.mock("@/pages/useNetProfitDetailsState", () => ({
  useNetProfitDetailsState: () => ({
    accountOrder: { canArrange: false, arranging: false, setArranging: () => {}, isSaving: false },
    clearDates: () => {},
    data: {
      forUsTotal: 100,
      onUsTotal: 40,
      netPosition: 60,
      forUs: { accounts: [] },
      onUs: { accounts: [] },
      equity: { total: 25, accounts: [] },
    },
    displayLayout: undefined,
    downloadExcel: () => {},
    error: null,
    formatAmount: (value: number) => String(value),
    fromDate: undefined,
    fxHistorySide: null,
    isFiltered: false,
    isLoading: false,
    orderActions: undefined,
    parseLocalDate: () => undefined,
    refetch: () => {},
    selectFrom: () => {},
    selectTo: () => {},
    selectedCompany: state.company,
    sendWhatsApp: () => {},
    setFxHistorySide: () => {},
    toDate: undefined,
  }),
}));
vi.mock("@/pages/netprofitdetails/ErpOperatingReconciliation", () => ({
  ErpOperatingReconciliation: () => <div data-testid="operating-reconciliation" />,
}));
vi.mock("@/pages/NetProfitDetailsPageHeaderSection", () => ({
  NetProfitDetailsPageHeaderSection: () => null,
  NetProfitDetailsSection: () => null,
}));
vi.mock("@/pages/NetProfitFormulaCard", () => ({ NetProfitFormulaCard: () => null }));

import NetProfitDetails from "@/pages/NetProfitDetails";

afterEach(() => cleanup());

function show(company: Record<string, unknown>, me: Record<string, unknown>) {
  state.company = company;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(["/api/auth/me"], { id: "u1", ...me });
  render(
    <QueryClientProvider client={client}>
      <NetProfitDetails />
    </QueryClientProvider>
  );
}

const reconciliation = () => screen.queryByTestId("operating-reconciliation");
const equity = () => screen.queryByText("Partner Capital / Equity");

describe("Net Position details visibility", () => {
  it("shows the operating reconciliation only for the effective Developer role", () => {
    show({ id: 1, role: "Admin" }, { role: "Admin", currentRole: "Developer" });
    expect(reconciliation()).not.toBeNull();
    cleanup();

    show({ id: 1, role: "Developer" }, { role: "Developer", currentRole: "Admin" });
    expect(reconciliation()).toBeNull();
    cleanup();

    show({ id: 1, role: "Developer" }, { role: "Admin" });
    expect(reconciliation()).not.toBeNull();
    cleanup();

    show({ id: 1, role: "Owner" }, { role: "Owner" });
    expect(reconciliation()).toBeNull();
  });

  it("shows Partner Capital / Equity only for a supplier-partner company", () => {
    show({ id: 1, role: "Admin", companyType: "supplier_partner" }, { role: "Admin" });
    expect(equity()).not.toBeNull();
    cleanup();

    for (const companyType of ["erp", "factory", undefined]) {
      show({ id: 1, role: "Admin", companyType }, { role: "Admin" });
      expect(equity(), String(companyType)).toBeNull();
      cleanup();
    }
  });
});

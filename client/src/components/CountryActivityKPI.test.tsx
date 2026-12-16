import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ContextType, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CompanyContext } from "@/contexts/CompanyContext";
import { CountryActivityKPI } from "./CountryActivityKPI";

function withCompany(id: number, children: ReactNode) {
  const value: ContextType<typeof CompanyContext> = {
    selectedCompany: { id, code: `C${id}`, name: `Company ${id}`, active: true, role: "Admin", companyType: "erp" },
    companies: [],
    isLoading: false,
    isCheckingCompanySession: false,
    error: null,
    selectCompany: async () => true,
  };
  return <CompanyContext.Provider value={value}>{children}</CompanyContext.Provider>;
}

function renderKpi(client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  return render(<QueryClientProvider client={client}>{withCompany(1, <CountryActivityKPI />)}</QueryClientProvider>);
}

const activity = (totalPurchases: number) => ({
  companies: [{ id: 9, name: "Other ERP", code: "OE", totalOffloads: 0, totalPurchases, days: [] }],
});

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ companies: [] }), { status: 200 }))
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("CountryActivityKPI header", () => {
  it("keeps the expand toggle and the day navigator as sibling controls", () => {
    renderKpi();
    const toggle = screen.getByTestId("button-country-activity-expand");

    expect(toggle.tagName).toBe("BUTTON");
    expect(toggle.querySelector("button, a[href], [role=button]")).toBeNull();
    expect(toggle.contains(screen.getByTestId("button-activity-prev"))).toBe(false);
  });

  it("toggles on its own button, not from the day navigator", () => {
    renderKpi();
    const toggle = screen.getByTestId("button-country-activity-expand");
    expect(toggle).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(screen.getByTestId("button-activity-prev"));
    expect(toggle).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
  });
});

describe("CountryActivityKPI company scope", () => {
  it("never shows the previous company's activity after a company switch", async () => {
    const answers = [activity(3), activity(0)];
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(answers.shift()), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = render(
      <QueryClientProvider client={client}>{withCompany(1, <CountryActivityKPI />)}</QueryClientProvider>
    );
    await waitFor(() => expect(screen.getByTestId("badge-total-purchases")).toHaveTextContent("3 imported"));

    view.rerender(<QueryClientProvider client={client}>{withCompany(2, <CountryActivityKPI />)}</QueryClientProvider>);
    expect(screen.queryByText("3 imported")).toBeNull();
    await waitFor(() => expect(screen.getByTestId("badge-total-purchases")).toHaveTextContent("0 imported"));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

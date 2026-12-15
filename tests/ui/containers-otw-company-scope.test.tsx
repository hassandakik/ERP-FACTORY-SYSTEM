/**
 * Containers OTW reads its viewer from the shared authenticated-user query and
 * scopes the container list to the selected company: the list key follows a
 * company switch, waits for a selected company, honours the session role
 * (currentRole) for access, including authorized all-company reads in Properties.
 */
import React from "react";
import { act, renderHook } from "@testing-library/react";
import { TestUsdCurrencyProvider } from "./testCurrencyProvider";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  company: null as { id: number; companyType: string } | null,
  requests: [] as Array<{ companyIdentity: string | number; allCompanies: boolean; enabled: boolean }>,
}));
vi.mock("@/contexts/CompanyContext", () => ({ useCompany: () => ({ selectedCompany: h.company }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/pages/git-containers/usePaginatedGITContainers", () => ({
  usePaginatedGITContainers: (args: (typeof h.requests)[number]) => {
    h.requests.push(args);
    return {
      data: undefined,
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
      loadContainerDetail: vi.fn(),
    };
  },
}));

import { useGITContainersState } from "@/pages/git-containers/useGITContainersState";
import { authenticatedUserQueryKey } from "@/contracts/sessionQueryContracts";

function mount(me: Record<string, unknown>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(authenticatedUserQueryKey, me);
  return renderHook(() => useGITContainersState(), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>
        <TestUsdCurrencyProvider>{children}</TestUsdCurrencyProvider>
      </QueryClientProvider>
    ),
  });
}

describe("Containers OTW company scope", () => {
  it("keys the list by the selected company and follows a company switch", () => {
    h.company = null;
    const { result, rerender } = mount({ id: "u1", username: "rania", role: "Manager", currentRole: "Admin" });
    expect(h.requests.at(-1)).toMatchObject({ companyIdentity: "no-company", enabled: false });

    h.company = { id: 7, companyType: "erp" };
    rerender();
    expect(result.current.isAllowed).toBe(true);
    expect(h.requests.at(-1)).toMatchObject({ companyIdentity: 7, allCompanies: false, enabled: true });

    h.company = { id: 9, companyType: "erp" };
    rerender();
    expect(h.requests.at(-1)).toMatchObject({ companyIdentity: 9 });

    act(() => result.current.setAllCompanies(true));
    expect(h.requests.at(-1)).toMatchObject({ companyIdentity: "all:u1", allCompanies: true });
  });

  it("loads one continuous list in fixed chunks with no user-facing page state", () => {
    h.company = { id: 7, companyType: "erp" };
    const { result } = mount({ id: "u1", username: "rania", role: "Admin", currentRole: "Admin" });
    expect(h.requests.at(-1)).toMatchObject({ pageSize: 50 });
    expect(h.requests.at(-1)).not.toHaveProperty("page");
    expect(result.current).not.toHaveProperty("page");
    expect(result.current).not.toHaveProperty("setPage");
  });

  it("allows Properties admins to switch between all accessible companies and their own company", () => {
    h.company = { id: 4, companyType: "properties" };
    const { result } = mount({ id: "u2", username: "lina", role: "Admin", currentRole: "Admin" });
    expect(result.current.restrictedToCurrentCompany).toBe(false);
    expect(h.requests.at(-1)).toMatchObject({ companyIdentity: 4, allCompanies: false });
    act(() => result.current.setAllCompanies(true));
    expect(h.requests.at(-1)).toMatchObject({ companyIdentity: "all:u2", allCompanies: true });
    act(() => result.current.setAllCompanies(false));
    expect(h.requests.at(-1)).toMatchObject({ companyIdentity: 4, allCompanies: false });
  });

  it.each(["ERP Tester", "View Only", "Create Only"])("keeps %s within the selected company", (role) => {
    h.company = { id: 4, companyType: "properties" };
    const { result } = mount({ id: "restricted", role: "Admin", currentRole: role });
    expect(result.current.restrictedToCurrentCompany).toBe(true);
    act(() => result.current.setAllCompanies(true));
    expect(h.requests.at(-1)).toMatchObject({ companyIdentity: 4, allCompanies: false });
  });

  it("refuses roles without tracking access", () => {
    h.company = { id: 7, companyType: "erp" };
    const cashier = mount({ id: "u3", username: "pos", role: "Admin", currentRole: "POS" });
    expect(cashier.result.current.isAllowed).toBe(false);
    expect(h.requests.at(-1)).toMatchObject({ enabled: false });
  });
});

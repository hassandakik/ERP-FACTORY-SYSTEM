/**
 * Factory bootstrap requests (/api/factory/my-access, /api/my-permissions and
 * /api/factory/settings) run only for a signed-in, non-POS user of a Factory
 * company, and a failed bootstrap offers recovery with a way back to sign-in.
 * The bootstrap-error route decision is rendered in tests/ui/route-guards-render.test.tsx.
 */
import React from "react";
import { act, render, renderHook, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import { useAuthenticatedAppData } from "@/app/useAuthenticatedAppData";
import { AppLoadingState } from "@/app/AppLoadingState";

const FACTORY_BOOTSTRAP = ["/api/factory/my-access", "/api/my-permissions", "/api/factory/settings"];

async function requestedRoots(options: Parameters<typeof useAuthenticatedAppData>[0]) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, queryFn: () => new Promise(() => undefined) } },
  });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  renderHook(() => useAuthenticatedAppData(options), { wrapper });
  await act(async () => undefined);
  return client
    .getQueryCache()
    .getAll()
    .filter((query) => query.state.fetchStatus === "fetching" || query.state.status !== "pending" || query.isActive())
    .filter((query) => !query.isDisabled())
    .map((query) => String(query.queryKey[0]));
}

describe("authenticated app Factory bootstrap", () => {
  it("requests Factory access, permissions and settings only for a Factory company user", async () => {
    for (const companyType of ["factory", "factory_v2"]) {
      const roots = await requestedRoots({ selectedCompanyId: 7, companyType, userPresent: true, isPOS: false });
      expect(roots, companyType).toEqual(expect.arrayContaining(FACTORY_BOOTSTRAP));
    }
    for (const options of [
      { selectedCompanyId: 7, companyType: "erp", userPresent: true, isPOS: false },
      { selectedCompanyId: 7, companyType: "factory", userPresent: true, isPOS: true },
      { selectedCompanyId: 7, companyType: "factory", userPresent: false, isPOS: false },
      { selectedCompanyId: undefined, companyType: "factory", userPresent: true, isPOS: false },
    ]) {
      const roots = await requestedRoots(options);
      for (const root of FACTORY_BOOTSTRAP) expect(roots, JSON.stringify(options)).not.toContain(root);
    }
  });

  it("offers reload and sign-in when bootstrap data could not be loaded", () => {
    render(<AppLoadingState showRecovery />);
    expect(screen.getByText("Application data could not be loaded")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Go to sign in" })).toBeInTheDocument();
  });
});

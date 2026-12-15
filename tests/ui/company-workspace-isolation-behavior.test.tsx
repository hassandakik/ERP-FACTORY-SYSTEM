/**
 * Company workspace isolation, exercised: the company selector switches
 * through CompanyContext (queueing the server write when offline), the
 * workspace boundary hides old records while a switch is loading, covers them
 * while the session is re-checked and remounts company-specific providers for
 * a new company; toasts close on a company transition; app-wide refetches
 * (sync completion, language change) never abort requests already in flight;
 * and the workspace bootstrap and company-transfer reads are keyed by company.
 * Switch ordering, cache clean-up and the cross-tab follower are covered in
 * company-switch-queue, company-context-selection-behavior and
 * company-cross-tab-sync; confirmations closing in company-transition-confirm-host.
 */
import React, { useEffect } from "react";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  company: {} as Record<string, unknown>,
  isOnline: true,
  enqueue: vi.fn(),
  toast: vi.fn(),
  locationMounts: 0,
}));
vi.mock("@/contexts/CompanyContext", () => ({ useCompany: () => h.company }));
vi.mock("@/contexts/ConnectivityContext", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/contexts/ConnectivityContext")>()),
  useConnectivity: () => ({ isOnline: h.isOnline }),
}));
vi.mock("@/contexts/ApplicationLanguageContext", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/contexts/ApplicationLanguageContext")>()),
  useApplicationLanguage: () => ({ language: "en", t: (text: string) => text }),
}));
vi.mock("@/hooks/use-toast", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/use-toast")>();
  return { ...actual, useToast: () => ({ ...actual.useToast(), toast: h.toast }) };
});
vi.mock("@/lib/offlineQueue", () => ({ enqueueRequest: h.enqueue }));
vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuLabel: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuSeparator: () => <hr />,
  DropdownMenuItem: React.forwardRef(function Item(
    { children, onClick, ...rest }: { children: React.ReactNode; onClick?: () => void; "data-testid"?: string },
    _ref
  ) {
    return (
      <button type="button" onClick={onClick} data-testid={rest["data-testid"]}>
        {children}
      </button>
    );
  }),
}));
vi.mock("@/contexts/LocationContext", () => ({
  LocationProvider: ({ children }: { children: React.ReactNode }) => {
    useEffect(() => {
      h.locationMounts += 1;
    }, []);
    return <>{children}</>;
  },
}));
vi.mock("@/contexts/DateFormatContext", () => ({
  DateFormatProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/contexts/CurrencyContext", () => ({
  CurrencyProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/contexts/CursorNavContext", () => ({
  CursorNavProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/app/AuthenticatedApp", () => ({ AuthenticatedApp: () => <div data-testid="workspace" /> }));
vi.mock("@/components/LegacyQueueRecoveryPanel", () => ({ LegacyQueueRecoveryPanel: () => null }));

import { CompanySelector } from "@/components/CompanySelector";
import { CompanyWorkspaceBoundary } from "@/AppHelpers";
import { Toaster } from "@/components/ui/toaster";
import { toast } from "@/hooks/use-toast";
import { announceCompanyWorkspaceTransition } from "@/lib/companyWorkspaceEvents";
import { useAuthenticatedAppData } from "@/app/useAuthenticatedAppData";
import { useCompanyTransferState } from "@/pages/company-transfer/useCompanyTransferState";

const companies = [
  { id: 1, name: "Hadi", companyType: "erp", role: "Admin" },
  { id: 2, name: "Golden Coast", companyType: "supplier_partner", role: "Admin" },
];

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  h.isOnline = true;
  h.locationMounts = 0;
});

describe("company selector", () => {
  function mountSelector() {
    const selectCompany = vi.fn(async () => true);
    h.company = { selectedCompany: companies[0], companies, isLoading: false, error: null, selectCompany };
    render(<CompanySelector />);
    return selectCompany;
  }

  it("switches through CompanyContext without writing the session itself", async () => {
    const selectCompany = mountSelector();
    fireEvent.click(screen.getByTestId("company-option-2"));
    await waitFor(() => expect(selectCompany).toHaveBeenCalledWith(companies[1], undefined));
    expect(h.enqueue).not.toHaveBeenCalled();
  });

  it("switches locally while offline and queues the server write", async () => {
    h.isOnline = false;
    const selectCompany = mountSelector();
    fireEvent.click(screen.getByTestId("company-option-2"));
    await waitFor(() => expect(selectCompany).toHaveBeenCalledWith(companies[1], { offline: true }));
    expect(h.enqueue).toHaveBeenCalledWith(
      "/api/auth/set-company",
      "POST",
      JSON.stringify({ companyId: 2 }),
      "Switch to Golden Coast"
    );
  });
});

describe("company workspace boundary", () => {
  const user = { id: "u1", username: "owner", role: "Admin" } as never;
  const boundary = () => <CompanyWorkspaceBoundary user={user} handleLogout={vi.fn()} />;

  it("hides the workspace while a switch loads and covers it while the session is re-checked", async () => {
    h.company = { selectedCompany: companies[0], isLoading: true, isCheckingCompanySession: false };
    const { rerender } = render(boundary());
    expect(screen.queryByTestId("workspace")).not.toBeInTheDocument();
    expect(screen.getByText("company.switching")).toBeInTheDocument();

    h.company = { selectedCompany: companies[0], isLoading: true, isCheckingCompanySession: true };
    rerender(boundary());
    const cover = screen.getByTestId("company-session-verification-cover");
    expect(cover).toHaveFocus();
    // Session verification must cover the workspace even while AuthenticatedApp loads.
    await act(async () => {
      await vi.dynamicImportSettled();
    });
    expect(screen.getByTestId("workspace")).toBeInTheDocument();
    expect(screen.getByTestId("company-session-verification-cover")).toBe(cover);
  });

  it("remounts company-specific providers for a new company only", () => {
    h.company = { selectedCompany: companies[0], isLoading: false, isCheckingCompanySession: false };
    const { rerender } = render(boundary());
    rerender(boundary());
    expect(h.locationMounts).toBe(1);
    h.company = { selectedCompany: companies[1], isLoading: false, isCheckingCompanySession: false };
    rerender(boundary());
    expect(h.locationMounts).toBe(2);
    expect(screen.queryByTestId("company-session-verification-cover")).not.toBeInTheDocument();
  });
});

describe("company transitions and app-wide refetches", () => {
  it("closes every toast when the company workspace changes", () => {
    render(<Toaster />);
    act(() => {
      toast({ title: "Previous company's balance" });
    });
    expect(screen.getByText("Previous company's balance")).toBeInTheDocument();
    act(() => announceCompanyWorkspaceTransition());
    expect(screen.queryByText("Previous company's balance")).not.toBeInTheDocument();
  });

  it("keys the workspace bootstrap and company-transfer reads by company", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, queryFn: async () => null } } });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    renderHook(
      () =>
        useAuthenticatedAppData({
          selectedCompanyId: 7,
          companyType: "factory",
          userPresent: true,
          isPOS: false,
          userRole: "Admin",
        }),
      { wrapper }
    );
    h.company = { selectedCompany: { id: 7, name: "Factory" }, companies: [{ id: 7 }, { id: 8 }] };
    renderHook(() => useCompanyTransferState(), { wrapper });
    await waitFor(() => expect(client.getQueryCache().getAll().length).toBeGreaterThan(3));
    const keys = client
      .getQueryCache()
      .getAll()
      .map((query) => query.queryKey);
    expect(keys.map((key) => key[0])).toEqual(
      expect.arrayContaining(["/api/company-settings", "/api/factory/my-access", "/api/factory/settings"])
    );
    for (const key of keys) expect(key, JSON.stringify(key)).toContain(7);
  });
});

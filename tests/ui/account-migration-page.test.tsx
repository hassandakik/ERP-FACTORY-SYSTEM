/**
 * Account Migration, exercised: the source company's ledgers come from the
 * dedicated authorized migration read (not the generic ledger list), a failed
 * read is shown with a retry instead of an empty list, and the persisted active
 * migrations offer "Move back", which sends the saved accounts and moved
 * vouchers to the undo endpoint and refreshes the list.
 */
import React from "react";
import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(async () => ({ json: async () => ({ success: true }) })),
  responses: new Map<string, { status: number; body: unknown }>(),
}));
vi.mock("@/lib/queryClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/queryClient")>()),
  apiRequest: mocks.apiRequest,
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import AccountMigration from "@/pages/account-migration/AccountMigration";
import { useAccountMigrationState } from "@/pages/account-migration/useAccountMigrationState";

const pending = {
  migrationId: "m-1",
  srcCompanyId: 13,
  destCompanyId: 20,
  accountIds: [501],
  movedVoucherIds: [900, 901],
  accounts: [{ accountId: 501, originalCode: "CASH-1", finalCode: "CASH-1-M" }],
};

beforeEach(() => {
  mocks.apiRequest.mockClear();
  mocks.responses.clear();
  mocks.responses.set("/api/admin/account-migration/companies", {
    status: 200,
    body: [
      { id: 13, name: "Rentals", code: "RNT", companyType: "properties" },
      { id: 20, name: "Trading", code: "TRD", companyType: "erp" },
    ],
  });
  mocks.responses.set("/api/admin/account-migration/pending", { status: 200, body: [pending] });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const reply = mocks.responses.get(url) ?? { status: 404, body: { message: "unexpected" } };
      return { ok: reply.status < 400, status: reply.status, json: async () => reply.body };
    })
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={client()}>{children}</QueryClientProvider>
);

describe("Account Migration source accounts", () => {
  it("reads the source company's ledgers through the dedicated migration endpoint", async () => {
    mocks.responses.set("/api/admin/account-migration/accounts/13", {
      status: 200,
      body: [{ id: 501, code: "CASH-1", name: "Cash", companyId: 13 }],
    });
    const { result } = renderHook(() => useAccountMigrationState(), { wrapper });
    act(() => result.current.setSrcCompanyId("13"));
    await waitFor(() => expect(result.current.srcAccounts).toHaveLength(1));
    const urls = (fetch as unknown as { mock: { calls: [string][] } }).mock.calls.map(([url]) => url);
    expect(urls).toContain("/api/admin/account-migration/accounts/13");
    expect(urls.some((url) => url.startsWith("/api/ledger-accounts"))).toBe(false);
  });

  it("reports a failed read instead of an empty list, and retries", async () => {
    mocks.responses.set("/api/admin/account-migration/accounts/13", { status: 403, body: { message: "No access" } });
    const { result } = renderHook(() => useAccountMigrationState(), { wrapper });
    act(() => result.current.setSrcCompanyId("13"));
    await waitFor(() => expect(result.current.srcAccountsError).toBe(true));
    expect(result.current.srcAccountsQueryError?.message).toBe("No access");

    mocks.responses.set("/api/admin/account-migration/accounts/13", { status: 200, body: [{ id: 501 }] });
    await act(async () => {
      await result.current.refetchSrcAccounts();
    });
    await waitFor(() => expect(result.current.srcAccountsError).toBe(false));
    expect(result.current.srcAccounts).toHaveLength(1);
  });
});

describe("Account Migration move back", () => {
  it("offers each active migration and sends its saved accounts and vouchers to undo", async () => {
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={client()}>
        <Router hook={memoryLocation({ path: "/account-migration" }).hook}>
          <AccountMigration />
        </Router>
      </QueryClientProvider>
    );
    expect(await screen.findByText(/Active migrations/)).toBeInTheDocument();
    const pendingReads = () =>
      (fetch as unknown as { mock: { calls: [string][] } }).mock.calls.filter(
        ([url]) => url === "/api/admin/account-migration/pending"
      ).length;
    const readsBefore = pendingReads();
    await user.click(await screen.findByRole("button", { name: /Move back to Rentals/ }));
    await user.click(await screen.findByRole("button", { name: "Confirm move back" }));
    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalled());
    expect(mocks.apiRequest).toHaveBeenCalledWith("POST", "/api/admin/account-migration/undo", {
      accounts: [{ accountId: 501, originalCode: "CASH-1" }],
      movedVoucherIds: [900, 901],
      srcCompanyId: 13,
      destCompanyId: 20,
    });
    // The list is read again so the moved-back migration disappears.
    await waitFor(() => expect(pendingReads()).toBeGreaterThan(readsBefore));
  });
});

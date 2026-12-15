import { defined } from "@shared/defined";
import React from "react";
import { act, screen, waitFor } from "@testing-library/react";
import Accounts from "@/pages/accounts/Accounts";
import { queryClient } from "@/lib/queryClient";
import { DirectoryChunks } from "@/components/DirectoryChunks";
import { renderPage } from "../pageHarness";
import { ACCOUNTS, accountsApi } from "./accountsFixtures";

beforeEach(() => {
  sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

it("loads edit-only parent groups on demand, then reuses them when the editor reopens", async () => {
  const page = renderPage(<Accounts />, { api: accountsApi });
  const edit = await screen.findByTestId("button-edit-account-3");
  const groupReads = () => page.api.callsTo("GET", "/api/ledger-accounts/parent-groups");
  expect(groupReads()).toHaveLength(0);
  await page.user.click(edit);
  await waitFor(() => expect(groupReads()).toHaveLength(1));
  await page.user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await page.user.click(edit);
  await screen.findByRole("dialog");
  expect(groupReads()).toHaveLength(1);
  expect(page.api.callsTo("GET", "/api/accounts/all")).toHaveLength(1);
});

it("keeps a cached Factory directory and its statement requests out of a Find-only deep link", async () => {
  const page = renderPage(<Accounts />, {
    route: "/factory/accounts?accountId=3&accountType=ledger",
    appMode: "factory",
    factoryAccess: { companyId: 1, hasFactoryAccess: true, hiddenCostFields: ["hide_tab_accounts_view"] },
    api: () => {
      queryClient.setQueryData(["/api/factory/accounts/list", 1, null, "book-balance", "factory"], {
        accounts: ACCOUNTS,
      });
    },
  });
  expect(await screen.findByText("Find any voucher")).toBeVisible();
  expect(screen.queryByRole("tab", { name: "View Accounts" })).toBeNull();
  expect(
    page.api.calls.filter((call) =>
      /accounts\/list|account-display-layout|parent-groups|wallets|transactions|whatsapp-rule/.test(call.path)
    )
  ).toEqual([]);
});

it("reuses Find Voucher results only for the active company, and never searches on the account list", async () => {
  const page = renderPage(<Accounts />, {
    api: (api) => {
      accountsApi(api);
      queryClient.setQueryData(["/api/vouchers/search", 2, "erp", "123"], [{ id: 99, description: "Other company" }]);
      api.get("/api/vouchers/search", [
        {
          id: 1,
          description: "Current company",
          voucherType: "Receipt",
          totalAmount: "123",
          voucherDate: "2026-12-01",
        },
      ]);
    },
  });
  const view = await screen.findByRole("tab", { name: "View Accounts" });
  const find = screen.getByRole("tab", { name: "Find Voucher" });
  await page.user.click(find);
  await page.user.type(screen.getByTestId("input-find-voucher"), "123");
  await screen.findByText("Current company");
  expect(screen.queryByText("Other company")).toBeNull();
  await page.user.click(view);
  await act(async () => {
    await queryClient.invalidateQueries({ queryKey: ["/api/vouchers/search"] });
  });
  expect(page.api.callsTo("GET", "/api/vouchers/search")).toHaveLength(1);
  await page.user.click(find);
  await screen.findByText("Current company");
  expect(page.api.callsTo("GET", "/api/accounts/all")).toHaveLength(1);
});

it("opens every directory row for native find and print, then restores viewport rendering", async () => {
  const observers = new Map<Element, IntersectionObserverCallback>();
  class Observer {
    constructor(private readonly callback: IntersectionObserverCallback) {}
    observe(element: Element) {
      observers.set(element, this.callback);
    }
    disconnect = vi.fn();
  }
  vi.stubGlobal("IntersectionObserver", Observer);
  try {
    const page = renderPage(
      <DirectoryChunks
        count={161}
        render={(start, end) =>
          Array.from({ length: end - start }, (_, i) => <span key={start + i}>Account {start + i}</span>)
        }
      />
    );
    expect(screen.getByText("Account 39")).toBeInTheDocument();
    expect(screen.queryByText("Account 160")).toBeNull();
    const last = defined([...observers.entries()].at(-1), "[...observers.entries()].at(-1)");
    act(() =>
      last[1](
        [{ isIntersecting: true, boundingClientRect: { height: 40 } } as IntersectionObserverEntry],
        {} as IntersectionObserver
      )
    );
    expect(screen.getByText("Account 160")).toBeVisible();
    await page.user.click(screen.getByRole("button", { name: "Show all 161 rows" }));
    expect(screen.getByText("Account 99")).toBeVisible();
    await page.user.click(screen.getByRole("button", { name: "Show nearby rows" }));
    expect(screen.queryByText("Account 99")).toBeNull();
    act(() => window.dispatchEvent(new Event("beforeprint")));
    expect(screen.getAllByText(/^Account \d+$/)).toHaveLength(161);
    act(() => window.dispatchEvent(new Event("afterprint")));
    expect(screen.queryByText("Account 99")).toBeNull();
  } finally {
    vi.unstubAllGlobals();
  }
});

it("rejects a statement page decoded after a company switch", async () => {
  const { fetchAccountStatementChunk } = await import("@/lib/accountStatementContinuousClient");
  const { activateCompanyCacheScope, beginCompanyCacheTransition, _testOnly_resetCompanyCacheScope } =
    await import("@/lib/companyCacheScope");
  let finish: (data: unknown) => void = () => undefined;
  const decoding = new Promise((resolve) => {
    finish = resolve;
  });
  const json = vi.fn(() => decoding);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json }))
  );
  try {
    activateCompanyCacheScope(1);
    const result = fetchAccountStatementChunk("/api/accounts/ledger/1/transactions", null);
    await waitFor(() => expect(json).toHaveBeenCalled());
    beginCompanyCacheTransition();
    activateCompanyCacheScope(2);
    finish({ transactions: [{ entryId: 99 }] });
    await expect(result).rejects.toMatchObject({ name: "AbortError" });
  } finally {
    _testOnly_resetCompanyCacheScope();
    vi.unstubAllGlobals();
  }
});

/**
 * ERP Analytics reads its accounts with ?profile=analytics and accepts either
 * the bare array or the { accounts } envelope itself. It does so without
 * replacing window.fetch while mounted (it used to install a page-scoped fetch
 * patch that rewrote every /api/accounts/all request on the route).
 */
import React from "react";
import { waitFor } from "@testing-library/react";
import Analytics from "@/pages/analytics/Analytics";
import { API } from "@/lib/api/endpoints";
import { queryClient } from "@/lib/queryClient";
import { renderPage } from "../pageHarness";

const ACCOUNTS = [
  { id: 1, name: "Cash Box", code: "1001", accountType: "Asset", balance: "250.00" },
  { id: 2, name: "Sales", code: "4001", accountType: "Income", balance: "-900.00" },
];

function accountsQueryData() {
  return queryClient
    .getQueryCache()
    .findAll({ queryKey: [API.accounts.all.path] })
    .map((query) => query.state.data);
}

describe("Analytics accounts request", () => {
  it("unwraps the envelope itself and requests the analytics profile", async () => {
    const page = renderPage(<Analytics />, {
      route: "/analytics",
      api: (api) => api.get(API.accounts.all.path, { accounts: ACCOUNTS, total: 2 }),
    });

    await waitFor(() => expect(accountsQueryData()).toContainEqual(ACCOUNTS));
    const [request] = page.api.callsTo("GET", API.accounts.all.path);
    expect(request.query.get("profile")).toBe("analytics");
  });

  it("accepts a bare array too", async () => {
    renderPage(<Analytics />, {
      route: "/analytics",
      api: (api) => api.get(API.accounts.all.path, ACCOUNTS),
    });
    await waitFor(() => expect(accountsQueryData()).toContainEqual(ACCOUNTS));
  });

  it("leaves window.fetch alone while mounted and after unmount", async () => {
    const page = renderPage(<Analytics />, {
      route: "/analytics",
      api: (api) => api.get(API.accounts.all.path, ACCOUNTS),
    });
    await waitFor(() => expect(accountsQueryData()).toContainEqual(ACCOUNTS));
    expect(window.fetch).toBe(page.api.fetch);
    page.unmount();
    expect(window.fetch).toBe(page.api.fetch);
  });
});

/**
 * Factory restriction settings, exercised: in Factory mode the Users panel
 * reads the tenant-scoped Factory users endpoint, Factory tab checkboxes mean
 * "shown" (a hidden tab is unchecked and checking it shows it again), and the
 * sidebar's page filter shows a restricted user only their assigned pages.
 * The server side of the users list is exercised in
 * tests/factory-users-access-coverage.test.ts.
 */
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

import { UsersSection } from "@/pages/settings/users/UsersSection";
import { AdvancedRestrictionsSection } from "@/pages/settings/users/AdvancedRestrictionsSection";
import { FACTORY_TAB_GROUPS, FACTORY_TABS } from "@/pages/settings/users/UserManagementConstants";
import { isFactoryPageUrlVisible } from "@/components/factoryNavVisibility";

afterEach(() => cleanup());

function readsFor(appMode: string | undefined) {
  const keys: string[] = [];
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        queryFn: async ({ queryKey }) => {
          keys.push(String(queryKey[0]));
          return [];
        },
      },
    },
  });
  render(
    <QueryClientProvider client={client}>
      <UsersSection appMode={appMode} />
    </QueryClientProvider>
  );
  return keys;
}

describe("Factory restriction settings", () => {
  it("lists company users in Factory mode, and every login with its company access otherwise", async () => {
    const factory = readsFor("factory");
    await waitFor(() => expect(factory).toContain("/api/factory/users"));
    expect(factory).not.toContain("/api/users");
    cleanup();

    const erp = readsFor(undefined);
    await waitFor(() => expect(erp).toContain("/api/users"));
    // The logins alone carry no access profile; saving a user without it would reset their restrictions.
    expect(erp).toContain("/api/factory/users");
  });

  it("shows a tab as checked when visible and checks a hidden tab back to visible", () => {
    const [hidden, shown] = FACTORY_TABS.filter((tab) => !tab.grantKey);
    const setVisible = vi.fn();
    render(
      <AdvancedRestrictionsSection
        hiddenCostFields={[hidden.key]}
        openTabGroups={new Set(FACTORY_TAB_GROUPS)}
        setFactoryTabsVisible={setVisible}
        toggleTabGroup={vi.fn()}
      />
    );
    const hiddenBox = screen.getByTestId(`checkbox-tab-${hidden.key}`);
    expect(hiddenBox).toHaveAttribute("data-state", "unchecked");
    expect(screen.getByTestId(`checkbox-tab-${shown.key}`)).toHaveAttribute("data-state", "checked");

    fireEvent.click(hiddenBox);
    expect(setVisible).toHaveBeenCalledWith([hidden], true);
  });

  it("filters sidebar destinations to a restricted user's assigned pages", () => {
    const restricted = { fullAccess: false, pageKeys: ["factory/accounts"], hiddenCostFields: [] };
    const visible = (url: string, role = "Normal User") =>
      isFactoryPageUrlVisible(url, { myAccess: restricted, settings: {}, role, isAdmin: role === "Admin" });

    expect(visible("/factory/accounts")).toBe(true);
    expect(visible("/factory/vouchers")).toBe(false);
    expect(visible("/factory/vouchers", "Admin")).toBe(true);
    expect(
      isFactoryPageUrlVisible("/factory/accounts", { myAccess: undefined, settings: {}, role: "Admin", isAdmin: true })
    ).toBe(false);
  });
});

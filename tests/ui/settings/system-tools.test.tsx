/** System tools, the maintenance dialogs, who is online, login history, and the small preference cards. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { ActiveUsersSection } from "@/pages/settings/ActiveUsersSection";
import { ChristmasModePreferenceCard } from "@/pages/settings/ChristmasModePreferenceCard";
import { ChristmasModeSettingsCard } from "@/pages/settings/ChristmasModeSettingsCard";
import { CompanyTimezoneCard } from "@/pages/settings/CompanyTimezoneCard";
import { GlobalForceRefreshCard } from "@/pages/settings/GlobalForceRefreshCard";
import { LoginHistoryTab } from "@/pages/settings/LoginHistoryTab";
import { ParentCreditAccountSelect } from "@/pages/settings/ParentCreditAccountSelect";
import { SystemToolsTab } from "@/pages/settings/SystemToolsTab";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

afterEach(() => vi.restoreAllMocks());

type Tab = Parameters<typeof SystemToolsTab>[0];
const companies: Tab["companies"] = [];
const sandbox: Tab["companies"][number] = {
  id: 1,
  name: "GC",
  code: "GC",
  companyType: "erp",
  active: true,
  baseCurrency: "USD",
  displayCurrency: null,
  createdAt: new Date("2026-01-01T00:00:00Z"),
  parentCompanyId: null,
  rentalBillingDefault: "postpaid",
  transferWaGroupChatId: null,
  partnerName: null,
  partnerNameAr: null,
  specialRules: {},
};
const EMPTY = "/api/ledger-accounts/empty";
const DELETE = "/api/ledger-accounts/bulk-delete";

function openTools(props: Partial<Tab> = {}, options: RenderPageOptions = {}) {
  return renderPage(
    <SystemToolsTab
      appMode="erp"
      currentUser={{ role: "Developer" }}
      selectedCompany={{ id: 1, name: "GC" }}
      companies={companies}
      {...props}
    />,
    {
      role: "Developer",
      ...options,
      api: (api) => {
        api.get("/api/system/parent-company", { parentCompanyId: null });
        options.api?.(api);
      },
    }
  );
}

describe("clean empty accounts", () => {
  const accounts = [
    { id: 1, name: "Old Cash", code: "C1", accountType: "Asset" },
    { id: 2, name: "Old Loan", code: "L1", accountType: "Liability" },
    { id: 3, name: "Spare", code: "S1", accountType: "Asset" },
  ];
  async function openDialog(options: RenderPageOptions) {
    const page = openTools({}, options);
    await page.user.click(screen.getByRole("button", { name: "Clean Accounts" }));
    return { page, dialog: within(await screen.findByRole("dialog")) };
  }

  it("deletes only the ticked accounts still on screen", async () => {
    const { page, dialog } = await openDialog({
      api: (api) => {
        api.get(EMPTY, accounts);
        api.post(DELETE, { deleted: 1, skipped: 1 });
      },
    });
    await dialog.findByText("Spare");
    await page.user.click(dialog.getByRole("checkbox", { name: "Select all" }));
    expect(dialog.getByRole("button", { name: "Delete 3 Accounts" })).toBeEnabled();
    await page.user.click(dialog.getByRole("checkbox", { name: "Select Old Cash" }));
    await page.user.type(dialog.getByPlaceholderText("Search empty accounts..."), "old");
    expect(dialog.queryByText("Spare")).toBeNull();
    await page.user.click(dialog.getByRole("button", { name: "Delete 1 Accounts" }));
    expect(await screen.findByText("1 account(s) deleted, 1 skipped (not empty)")).toBeInTheDocument();
    expect(page.sent("POST", DELETE)).toEqual([{ accountIds: [2] }]);
  });

  it("says when the list cannot be read instead of claiming there are none", async () => {
    let refuse = true;
    const { page, dialog } = await openDialog({
      api: (api) => {
        api.get(EMPTY, () => (refuse ? respond(500, { message: "Down" }) : accounts));
        api.post(DELETE, respond(403, { message: "Admins only" }));
      },
    });
    const retry = await dialog.findByRole("button", { name: "Try again" });
    expect(dialog.queryByText("No empty accounts found")).toBeNull();
    refuse = false;
    await page.user.click(retry);
    await page.user.click(await dialog.findByRole("checkbox", { name: "Select Spare" }));
    await page.user.click(dialog.getByRole("button", { name: "Delete 1 Accounts" }));
    expect(await screen.findByText(/Admins only/)).toBeInTheDocument();
    expect(dialog.getByRole("checkbox", { name: "Select Spare" })).toBeChecked();
  });
});

describe("system tools", () => {
  it.each([
    ["erp", "/deleted-items", "/net-position-details"],
    ["factory", "/factory/deleted-items", "/factory/net-position-details"],
    ["properties", "/properties/deleted-items", "/properties/net-position-details"],
  ])("opens the %s versions of the tools", async (appMode, deleted, netPosition) => {
    const page = openTools({ appMode, currentUser: { role: "Admin" }, selectedCompany: null });
    await page.user.click(screen.getByTestId("button-action-card-deleted-items"));
    expect(page.path()).toBe(deleted);
    await page.user.click(screen.getByTestId("button-action-card-net-position"));
    expect(page.path()).toBe(netPosition);
    await page.user.click(screen.getByTestId("button-action-card-import-cycle"));
    expect(page.path()).toBe("/import-cycle-diagnostics");
    expect(screen.queryByTestId("select-parent-company")).toBeNull();
    expect(screen.queryAllByTestId("card-group-net-position")).toHaveLength(appMode === "erp" ? 1 : 0);
  });

  it("reports a parent company that was not saved", async () => {
    let answer: unknown = respond(500, { message: "Down" });
    const page = openTools(
      { companies: [{ ...sandbox, id: 7, name: "Holding" }] },
      { api: (api) => api.post("/api/system/parent-company", () => answer) }
    );
    const choose = async (name: string) => {
      await page.user.click(screen.getByTestId("select-parent-company"));
      await page.user.click(await screen.findByRole("option", { name }));
    };
    await choose("Holding");
    expect(await screen.findByText("Failed to update parent company.")).toBeInTheDocument();
    answer = {};
    await choose("Holding");
    expect(await screen.findByText("Parent company updated.")).toBeInTheDocument();
    expect(page.sent("POST", "/api/system/parent-company").at(-1)).toEqual({ parentCompanyId: 7 });
  });

  it("resets the chosen company and keeps the result on screen", async () => {
    const page = openTools(
      { companies: [{ ...sandbox, id: 7, name: "Sandbox" }] },
      { api: (api) => api.post("/api/companies/7/reset-data", { message: "Cleared 12 vouchers" }) }
    );
    await page.user.click(screen.getByRole("button", { name: "Reset Data" }));
    const dialog = within(await screen.findByRole("alertdialog"));
    expect(dialog.getByRole("button", { name: "Reset All Data" })).toBeDisabled();
    await page.user.click(dialog.getByRole("combobox"));
    await page.user.click(await screen.findByRole("option", { name: "Sandbox" }));
    await page.user.click(dialog.getByRole("button", { name: "Reset All Data" }));
    expect(await dialog.findByText("Cleared 12 vouchers")).toBeInTheDocument();
    expect(dialog.queryByRole("button", { name: "Reset All Data" })).toBeNull();
    await page.user.click(dialog.getByRole("button", { name: "Close" }));
    await page.user.click(screen.getByRole("button", { name: "Reset Data" }));
    expect(await screen.findByRole("button", { name: "Reset All Data" })).toBeDisabled();
  });
});

describe("who is online", () => {
  it("groups people by company, with how long ago they were seen", async () => {
    const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000 - 1000).toISOString();
    const row = { role: "User", currentRoute: "/", companyId: 1 };
    renderPage(<ActiveUsersSection />, {
      role: "Manager",
      api: (api) => {
        api.get("/api/companies", [{ id: 1, name: "GC Trading" }]);
        api.get("/api/user-presence", [
          { ...row, id: 1, userId: "a", username: "ann", lastSeen: ago(0) },
          { ...row, id: 2, userId: "b", username: "ben", lastSeen: ago(1) },
          { ...row, id: 3, userId: "c", username: "cat", lastSeen: ago(20), companyId: 5 },
          { ...row, id: 4, userId: "d", username: "dov", lastSeen: ago(70), companyId: null, role: null },
          { ...row, id: 5, userId: "e", username: "eva", lastSeen: ago(200), companyId: null },
        ]);
      },
    });
    expect(await screen.findByRole("heading", { name: "GC Trading" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "No Company Selected" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Unknown" })).toBeInTheDocument();
    for (const text of ["Just now", "1 min ago", "20 mins ago", "1 hour ago", "3 hours ago"]) {
      expect(screen.getAllByText(text).length).toBeGreaterThan(0);
    }
    expect(screen.queryByTestId("button-watch-a")).toBeNull();
  });

  it("retries when the list cannot be read", async () => {
    let answer: unknown = respond(500, { message: "Down" });
    const page = renderPage(<ActiveUsersSection />, { api: (api) => api.get("/api/user-presence", () => answer) });
    answer = [];
    await page.user.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No active users at the moment.")).toBeInTheDocument();
  });
});

describe("login history", () => {
  it("filters by user and names the device and place", async () => {
    let answer: unknown = respond(500, { message: "Down" });
    const row = { loginAt: "2026-05-01T08:00:00Z", ipAddress: "10.0.0.1", companyName: "GC" };
    const page = renderPage(<LoginHistoryTab />, { api: (api) => api.get("/api/login-history", () => answer) });
    const retry = await screen.findByRole("button", { name: "Try again" });
    answer = [
      { ...row, id: 1, username: "maya", city: "Kolwezi", country: "DRC", userAgent: "Windows NT 10" },
      { ...row, id: 2, username: "omar", ipAddress: null, companyName: null, userAgent: null },
    ];
    await page.user.click(retry);
    expect(await screen.findByTestId("text-login-location-1")).toHaveTextContent("Kolwezi, DRC");
    expect(screen.getByTestId("text-login-device-1")).toHaveTextContent("Windows");
    expect(screen.getByTestId("text-login-ip-2")).toHaveTextContent("-");
    await page.user.type(screen.getByTestId("input-filter-username"), "OMA");
    expect(screen.queryByTestId("row-login-1")).toBeNull();
    await page.user.type(screen.getByTestId("input-filter-username"), "x");
    expect(screen.getByText("No login history found.")).toBeInTheDocument();
  });
});

describe("parent credit account", () => {
  const SETTINGS = "/api/company-settings";
  const ACCOUNTS = "/api/ledger-accounts";
  const loan = { id: 5, name: "Head Office Loan", accountType: "Liability", active: true, deletedAt: null };

  it("offers active liabilities, and creates one and selects it", async () => {
    const page = renderPage(<ParentCreditAccountSelect company={{ id: 3 }} />, {
      api: (api) => {
        api.get(SETTINGS, { companyId: 3, parentCreditAccountId: 5 });
        api.get(ACCOUNTS, [
          loan,
          { ...loan, id: 6, name: "Closed", active: false },
          { ...loan, id: 7, name: "Till", accountType: "Asset" },
        ]);
        api.post(ACCOUNTS, { ...loan, id: 9, name: "New Loan" });
        api.post(SETTINGS, {});
      },
    });
    const trigger = screen.getByTestId("select-credit-account-3");
    await waitFor(() => expect(trigger).toHaveTextContent("Head Office Loan"));
    await page.user.click(trigger);
    expect((await screen.findAllByRole("option")).map((option) => option.textContent)).toEqual([
      "Not Set",
      "Head Office Loan",
      expect.stringContaining("Add Account"),
    ]);
    await page.user.click(screen.getByRole("option", { name: "Not Set" }));
    expect(await screen.findByText("Parent credit account updated")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("select-credit-account-3"));
    await page.user.click(await screen.findByRole("option", { name: /Add Account/ }));
    await page.user.type(screen.getByTestId("input-new-credit-account-3"), "New Loan");
    await page.user.click(screen.getByTestId("button-save-credit-account-3"));
    await waitFor(() =>
      expect(page.sent("POST", SETTINGS)).toEqual([
        { companyId: 3, parentCreditAccountId: null },
        { companyId: 3, parentCreditAccountId: 9 },
      ])
    );
    expect(page.sent("POST", ACCOUNTS)).toEqual([
      { companyId: 3, name: "New Loan", accountType: "Liability", subType: "Current Liability" },
    ]);
  });

  it("keeps the typed name when the account is refused", async () => {
    const page = renderPage(<ParentCreditAccountSelect company={{ id: 3 }} />, {
      api: (api) => {
        api.get(SETTINGS, respond(404, {}));
        api.get(ACCOUNTS, respond(500, {}));
        api.post(ACCOUNTS, respond(400, { message: "Name already used" }));
      },
    });
    await page.user.click(screen.getByTestId("select-credit-account-3"));
    await page.user.click(await screen.findByRole("option", { name: /Add Account/ }));
    await page.user.type(screen.getByTestId("input-new-credit-account-3"), "Loan");
    await page.user.click(screen.getByTestId("button-save-credit-account-3"));
    expect(await screen.findByText(/Name already used/)).toBeInTheDocument();
    expect(screen.getByTestId("input-new-credit-account-3")).toHaveValue("Loan");
    await page.user.click(screen.getByTestId("button-cancel-credit-account-3"));
    expect(screen.getByTestId("select-credit-account-3")).toBeInTheDocument();
  });
});

describe("small cards", () => {
  it("asks every browser to refresh", async () => {
    const page = renderPage(<GlobalForceRefreshCard />, {
      api: (api) => {
        api.post("/api/admin/force-refresh-all", respond(403, { message: "Admins only" }));
        api.post("/api/admin/force-refresh-privileged", {});
      },
    });
    const checked = vi.fn();
    window.addEventListener("erp:check-build-info", checked);
    await page.user.click(screen.getByTestId("button-force-refresh-all-users"));
    expect(await screen.findByText(/Admins only/)).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-force-refresh-privileged-users"));
    expect(await screen.findByText("Admin / Owner refresh requested")).toBeInTheDocument();
    expect(checked).toHaveBeenCalledTimes(1);
    window.removeEventListener("erp:check-build-info", checked);
  });

  it("saves the company timezone, and device time as no timezone", async () => {
    const page = renderPage(<CompanyTimezoneCard />, {
      api: (api) => {
        api.get("/api/company-settings", { timezone: "UTC" });
        api.post("/api/company-settings", {});
      },
    });
    const trigger = await screen.findByTestId("select-company-timezone");
    await waitFor(() => expect(trigger).toHaveTextContent("Coordinated Universal Time"));
    await page.user.click(trigger);
    await page.user.click(await screen.findByTestId("option-timezone-browser"));
    await page.user.click(screen.getByRole("button", { name: /^save/i }));
    expect(await screen.findByText("Timezone saved")).toBeInTheDocument();
    expect(page.sent("POST", "/api/company-settings")).toEqual([
      { companyId: page.session.company.id, timezone: null },
    ]);
  });

  const visuals = {
    intensity: "balanced",
    effects: { snowfall: true, santa: true, garlands: true, countdown: true, gifts: true, ambient: true },
  };
  const MODE = "/api/seasonal/christmas-mode";

  it("chooses who sees Christmas Mode, and keeps the edits when saving fails", async () => {
    let refuse = true;
    const page = renderPage(<ChristmasModeSettingsCard />, {
      role: "Developer",
      api: (api) => {
        const users = [
          { id: "u1", username: "maya" },
          { id: "u2", username: "omar" },
        ];
        api.get(`${MODE}/config`, { enabled: false, userIds: ["u1"], visuals, users });
        api.put(`${MODE}/config`, ({ body }) => (refuse ? respond(500, { message: "Down" }) : body));
      },
    });
    const save = screen.getByTestId("button-save-christmas-access");
    await screen.findByRole("checkbox", { name: "Allow Christmas Mode for maya" });
    await page.user.type(screen.getByLabelText("Search Christmas Mode users"), "oma");
    await page.user.click(await screen.findByRole("checkbox", { name: "Allow Christmas Mode for omar" }));
    expect(screen.queryByRole("checkbox", { name: "Allow Christmas Mode for maya" })).toBeNull();
    await page.user.click(screen.getByTestId("settings-switch-christmas-mode"));
    await page.user.click(screen.getByTestId("christmas-effect-santa"));
    await page.user.click(screen.getByTestId("christmas-intensity-full"));
    expect(screen.getByText("Enabled for 2 selected users once saved.")).toBeInTheDocument();
    await page.user.click(save);
    expect(await screen.findByText("Unable to update Christmas Mode")).toBeInTheDocument();
    expect(screen.getByTestId("christmas-selected-count")).toHaveTextContent("2 selected");
    refuse = false;
    await page.user.click(save);
    expect(await screen.findByText("Christmas Mode access saved")).toBeInTheDocument();
    expect(page.sent("PUT", `${MODE}/config`).at(-1)).toEqual({
      enabled: true,
      userIds: ["u1", "u2"],
      visuals: { intensity: "full", effects: { ...visuals.effects, santa: false } },
    });
  });

  it("turns the effects off for one account and previews them", async () => {
    let answer: unknown = {};
    const page = renderPage(<ChristmasModePreferenceCard />, {
      api: (api) => {
        api.get(MODE, { enabled: true, available: true, preferenceEnabled: true, visuals });
        api.put(`${MODE}/preference`, () => answer);
      },
    });
    const events: string[] = [];
    for (const name of ["christmas:sleigh-preview", "christmas:gift-preview"]) {
      window.addEventListener(name, () => events.push(name), { once: true });
    }
    await page.user.click(await screen.findByTestId("button-preview-christmas-santa"));
    await page.user.click(screen.getByTestId("button-preview-christmas-gift"));
    expect(events).toEqual(["christmas:sleigh-preview", "christmas:gift-preview"]);
    answer = respond(500, { message: "Down" });
    await page.user.click(screen.getByTestId("switch-my-christmas-mode"));
    expect(await screen.findByText("Couldn't update Christmas Mode")).toBeInTheDocument();
    answer = { enabled: true, available: true, preferenceEnabled: false, visuals };
    await page.user.click(screen.getByTestId("switch-my-christmas-mode"));
    expect(await screen.findByText("Christmas Mode turned off")).toBeInTheDocument();
    expect(page.sent("PUT", `${MODE}/preference`)).toEqual([{ enabled: false }, { enabled: false }]);
  });
});

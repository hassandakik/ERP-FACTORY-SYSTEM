/** Price groups, the settings hubs, and the stock transfer WhatsApp approval settings. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { EditLogTab } from "@/pages/settings/EditLogTab";
import { ExportAccountsSection } from "@/pages/settings/ExportAccountsSection";
import { FileStorageAndExport } from "@/pages/settings/FileStorageAndExport";
import { PosSetupHub } from "@/pages/settings/PosSetupHub";
import { PriceGroupsTab } from "@/pages/settings/PriceGroupsTab";
import { SessionsHub } from "@/pages/settings/SessionsHub";
import { StockTransferOrderApprovalSettings } from "@/pages/settings/StockTransferOrderApprovalSettings";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { captureDownloads, sheetRows, workbookSheets } from "./workbooks";

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/");
});

describe("price groups", () => {
  const GROUPS = "/api/location-price-groups";
  const open = (options: RenderPageOptions = {}) =>
    renderPage(<PriceGroupsTab />, {
      ...options,
      api: (api) => {
        api.get("/api/locations", [
          { id: 1, name: "Main", code: "M" },
          { id: 2, name: "Yard", code: "Y" },
          { id: 3, name: "Kiosk", code: "K" },
        ]);
        options.api?.(api);
      },
    });

  it("adds a group, and saves every group together", async () => {
    let answer: object = respond(400, { message: "Yard already follows Main" });
    const page = open({
      api: (api) => {
        api.get(GROUPS, [{ masterLocationId: 1, followerLocationIds: [2] }]);
        api.put(GROUPS, () => answer);
      },
    });
    expect(await screen.findByText(/^Pricing for/)).toHaveTextContent("Pricing for 1 location will follow Main.");
    expect(screen.queryByTestId("button-save-price-groups")).toBeNull();
    await page.user.click(screen.getByTestId("toggle-follower-0-2"));
    expect(screen.getByTestId("toggle-follower-0-2")).toHaveAttribute("aria-pressed", "false");
    await page.user.click(screen.getByTestId("toggle-follower-0-2"));
    await page.user.click(screen.getByTestId("button-add-price-group"));
    await page.user.click(screen.getByTestId("select-master-location-1"));
    expect(screen.queryByRole("option", { name: "Main" })).toBeNull();
    await page.user.click(await screen.findByRole("option", { name: "Kiosk" }));
    await page.user.click(screen.getByTestId("button-save-price-groups"));
    expect(await screen.findByText(/Yard already follows Main/)).toBeInTheDocument();
    answer = {};
    await page.user.click(screen.getByTestId("button-remove-group-1"));
    await page.user.click(screen.getByTestId("button-save-price-groups"));
    expect(await screen.findByText("Price groups saved")).toBeInTheDocument();
    expect(page.sent("PUT", GROUPS)).toEqual([
      {
        groups: [
          { masterLocationId: 1, followerLocationIds: [2] },
          { masterLocationId: 3, followerLocationIds: [] },
        ],
      },
      { groups: [{ masterLocationId: 1, followerLocationIds: [2] }] },
    ]);
  });

  it("does not offer an empty editor when the saved groups cannot be read", async () => {
    let answer: object = respond(500, { message: "Down" });
    const page = open({ api: (api) => api.get(GROUPS, () => answer) });
    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(screen.queryByTestId("button-add-price-group")).toBeNull();
    answer = [];
    await page.user.click(retry);
    expect(await screen.findByText(/No price groups configured/)).toBeInTheDocument();
  });
});

/** The block of accounts under one heading. */
function sectionOf(heading: HTMLElement): HTMLElement {
  const section = heading.parentElement;
  if (!section) throw new Error("heading has no section");
  return section;
}

describe("settings hubs", () => {
  it("moves between the session sections, hiding the watch tab from others", async () => {
    const page = renderPage(<SessionsHub isAdmin={false} isDev={false} />, {
      api: (api) => {
        api.get("/api/login-history", []);
        api.get("/api/sessions", []);
        api.get("/api/user-presence", []);
      },
    });
    expect(screen.queryByRole("tab", { name: "Active Users Watch" })).toBeNull();
    await page.user.click(screen.getByRole("tab", { name: "Login History" }));
    expect(await screen.findByText("No login history found.")).toBeInTheDocument();
    expect(window.location.search).toContain("tab=login-history");
  });

  it("opens the POS section named in the address", async () => {
    window.history.replaceState(null, "", "/settings?tab=price-groups");
    const page = renderPage(<PosSetupHub userRole="Admin" />, {
      api: (api) => {
        api.get("/api/locations", []);
        api.get("/api/location-price-groups", []);
      },
    });
    expect(await screen.findByText(/No price groups configured/)).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Price Groups" })).toHaveAttribute("aria-selected", "true");
    await page.user.click(screen.getByRole("tab", { name: "Exchange Rates" }));
    expect(window.location.search).toContain("tab=exchange-rates");
  });

  it("switches from stored files to account exports", async () => {
    const page = renderPage(<FileStorageAndExport />, {
      api: (api) => {
        api.get("/api/files", []);
        api.get("/api/file-folders", []);
      },
    });
    expect(await screen.findByTestId("button-upload-file")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("tab-export-accounts"));
    await waitFor(() => expect(screen.queryByTestId("button-upload-file")).toBeNull());
  });

  const ACCOUNTS = [
    { accountId: 5, type: "ledger", name: "Bolt / Co", code: "L5", balance: 10, balanceSide: "Dr" },
    { accountId: 5, type: "customer", name: "Bolt Co", balance: 7 },
    { accountId: 5, type: "factoryWorker", name: "bolt  co", balance: 3 },
    { accountId: 8, type: "ledger", name: "Unused", balance: 0 },
  ];

  it("exports exactly the ticked accounts, even when ids and names repeat", async () => {
    const downloads = captureDownloads();
    const page = renderPage(<ExportAccountsSection />, {
      api: (api) => {
        api.get("/api/accounts/all", ACCOUNTS);
        api.get("/api/accounts/customer/5/transactions", [
          {
            voucherDate: "2026-04-02T12:00:00Z",
            voucherNumber: "S-1",
            voucherType: "Sale",
            narration: "Bolts",
            debitAmount: "30.50",
          },
          { voucherNumber: "R-1", creditAmount: "10", voucherDescription: "Paid" },
        ]);
        api.get("/api/factory/workers/5/statement", []);
      },
    });
    const customer = within(within(sectionOf(await screen.findByText("Customers"))).getByTestId("label-account-5"));
    await page.user.click(customer.getByRole("checkbox"));
    expect(screen.getByTestId("badge-selected-count")).toHaveTextContent("1 selected");
    await page.user.click(within(sectionOf(screen.getByText("Workers"))).getByRole("checkbox"));
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-04-01" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-04-30" } });
    await page.user.click(screen.getByTestId("button-export-accounts"));
    expect(await screen.findByText("2 accounts exported successfully.")).toBeInTheDocument();
    const [call] = page.api.callsTo("GET", "/api/accounts/customer/5/transactions");
    expect([call.query.get("startDate"), call.query.get("endDate")]).toEqual(["2026-04-01", "2026-04-30"]);
    expect(page.api.callsTo("GET", "/api/accounts/ledger/5/transactions")).toEqual([]);
    const rows = await sheetRows(downloads[0].blob);
    expect(Array.from(rows[1], (value) => value ?? null)).toEqual([
      "02/04/2026",
      "S-1",
      "Sale",
      "Bolts",
      30.5,
      null,
      30.5,
    ]);
    expect(rows[2].at(-1)).toBe(20.5);
  });

  it("gives accounts with the same name their own sheets", async () => {
    const downloads = captureDownloads();
    const page = renderPage(<ExportAccountsSection />, {
      api: (api) => {
        api.get("/api/accounts/all", [ACCOUNTS[0], { ...ACCOUNTS[0], accountId: 6 }]);
        api.get("/api/accounts/ledger/5/transactions", []);
        api.get("/api/accounts/ledger/6/transactions", []);
      },
    });
    await screen.findAllByText("Bolt / Co");
    await page.user.click(screen.getByTestId("button-select-all-accounts"));
    await page.user.click(screen.getByTestId("button-export-accounts"));
    await waitFor(() => expect(downloads).toHaveLength(1));
    expect((await workbookSheets(downloads[0].blob)).sort()).toEqual(["Bolt  Co", "Bolt  Co (2)"]);
  });

  it("stops instead of exporting an empty sheet for an account it could not read", async () => {
    const downloads = captureDownloads();
    const page = renderPage(<ExportAccountsSection />, {
      api: (api) => {
        api.get("/api/accounts/all", ACCOUNTS);
        api.get("/api/accounts/ledger/5/transactions", respond(500, {}));
      },
    });
    await screen.findByText("Unused");
    await page.user.click(screen.getByTestId("button-select-all-accounts"));
    await page.user.click(screen.getByRole("checkbox", { name: /^bolt co/ }));
    await page.user.click(screen.getByTestId("button-export-accounts"));
    expect(await screen.findByText(/Bolt \/ Co: HTTP 500/)).toBeInTheDocument();
    expect(downloads).toEqual([]);
    await page.user.click(screen.getByTestId("button-clear-accounts"));
    expect(screen.getByTestId("button-export-accounts")).toBeDisabled();
    await page.user.type(screen.getByTestId("input-account-search"), "zzz");
    expect(screen.getByText("No accounts found")).toBeInTheDocument();
  });

  it("shows the edit log", async () => {
    renderPage(<EditLogTab selectedCompany={null} />, {
      api: (api) => api.get("/api/audit-log", { logs: [], total: 0 }),
    });
    expect(await screen.findByText("Recent Changes")).toBeInTheDocument();
  });
});

describe("stock transfer WhatsApp approval", () => {
  it("checks the main connection and the callback, and explains what is wrong", async () => {
    let state = "invalidCredentials";
    let readiness: object = respond(500, {});
    const page = open({
      api: (api) => {
        api.get(PATH, { ...settings, connected: true, webhookConfigured: true });
        api.get("/api/whatsapp/instance-state/main", () => ({ state }));
        api.get("/api/stock-transfer-order/wa-approval/webhook-readiness", () => readiness);
      },
    });
    expect(await screen.findByText("Main credentials rejected (401/403)")).toBeInTheDocument();
    for (const [next, text] of [
      ["notAuthorized", "Main WhatsApp disconnected"],
      ["sleepMode", "Main WhatsApp unavailable: sleepMode"],
      ["authorized", "Main WhatsApp authorized"],
    ]) {
      state = next;
      await page.user.click(screen.getByTestId("sto-wa-check-main-connection"));
      expect(await screen.findByText(text)).toBeInTheDocument();
    }
    await page.user.click(screen.getByTestId("sto-wa-verify-green-webhook"));
    expect(await screen.findByText("Could not read GREEN API webhook settings.")).toBeInTheDocument();
    readiness = {
      ready: false,
      mainConfigured: true,
      providerChecked: true,
      webhookHost: "old.example.com",
      message: "Wrong address",
    };
    await page.user.click(screen.getByTestId("sto-wa-verify-green-webhook"));
    expect(await screen.findByText(/Different or missing endpoint/)).toHaveTextContent("(host: old.example.com)");
    readiness = {
      ready: true,
      mainConfigured: true,
      providerChecked: true,
      endpointMatches: true,
      tokenMatches: true,
      incomingWebhookEnabled: true,
      outgoingPhoneWebhookEnabled: true,
      selfApprovalAccount: true,
      message: "OK",
    };
    await page.user.click(screen.getByTestId("sto-wa-verify-green-webhook"));
    expect(await screen.findByText(/Correct ERP endpoint/)).toBeInTheDocument();
    expect(screen.getByText("Callback bearer: Matches ERP")).toBeInTheDocument();
  });

  const PATH = "/api/stock-transfer-order/wa-approval/settings";
  const settings = {
    settings: { enabled: false, approvalGroupChatId: null, authorizedPhoneE164: null },
    connected: false,
    webhookConfigured: false,
    executionEnabled: true,
    deliveryEnabled: true,
    canConfigure: true,
    groups: [{ id: 1, name: "Approvers", chatId: "a@g.us" }],
    destinations: [{ id: 4, name: "Kolwezi", chatId: null, enabled: false }],
  };
  const open = (options: RenderPageOptions = {}) => renderPage(<StockTransferOrderApprovalSettings />, options);

  it("needs a group and a phone before approvals can be switched on", async () => {
    let answer: object = respond(400, { message: "Invalid phone" });
    const page = open({
      api: (api) => {
        api.get(PATH, settings);
        api.put(PATH, () => answer);
      },
    });
    expect(await screen.findByText("Main WhatsApp not configured")).toBeInTheDocument();
    expect(screen.getByText("ERP webhook token missing")).toBeInTheDocument();
    const save = screen.getByTestId("sto-wa-save-settings");
    await page.user.click(screen.getByLabelText("Enable requesting Stock Transfer Order approvals"));
    expect(save).toBeDisabled();
    await page.user.click(screen.getByTestId("sto-wa-approval-group"));
    await page.user.click(await screen.findByRole("option", { name: "Approvers" }));
    await page.user.type(screen.getByTestId("sto-wa-authorized-phone"), " +2431 ");
    await page.user.click(save);
    expect(await screen.findByText("Invalid phone")).toBeInTheDocument();
    answer = {};
    await page.user.click(save);
    expect(await screen.findByText("Stock Transfer Order approval settings saved")).toBeInTheDocument();
    expect(page.sent("PUT", PATH).at(-1)).toEqual({
      enabled: true,
      approvalGroupChatId: "a@g.us",
      authorizedPhoneE164: "+2431",
    });
  });

  it("saves where one destination's file is sent", async () => {
    const DEST = "/api/stock-transfer-order/wa-approval/destinations/4";
    let answer: object = respond(400, { message: "Unknown chat" });
    const page = open({
      api: (api) => {
        api.get(PATH, settings);
        api.put(DEST, () => answer);
      },
    });
    const row = within(await screen.findByTestId("sto-wa-destination-4"));
    const save = row.getByRole("button", { name: "Save recipient" });
    expect(save).toBeDisabled();
    await page.user.click(row.getByRole("combobox"));
    await page.user.click(await screen.findByRole("option", { name: "Approvers" }));
    expect(row.getByLabelText("Kolwezi WhatsApp recipient")).toHaveValue("a@g.us");
    await page.user.click(row.getByRole("switch"));
    await page.user.click(save);
    expect(await screen.findByText("Unknown chat")).toBeInTheDocument();
    answer = {};
    await page.user.click(save);
    expect(await screen.findByText("Kolwezi recipient saved")).toBeInTheDocument();
    expect(page.sent("PUT", DEST).at(-1)).toEqual({ chatId: "a@g.us", enabled: true });
  });

  it("is read-only without permission, and explains a load failure", async () => {
    const page = open({
      api: (api) =>
        api.get(PATH, { ...settings, canConfigure: false, executionEnabled: false, deliveryEnabled: false }),
    });
    expect(await screen.findByText("Final Excel delivery paused")).toBeInTheDocument();
    expect(screen.getByTestId("sto-wa-save-settings")).toBeDisabled();
    expect(screen.getByTestId("sto-wa-authorized-phone")).toBeDisabled();
    page.unmount();
    open({ api: (api) => api.get(PATH, respond(500, {})) });
    expect(await screen.findByText("Could not load approval settings.")).toBeInTheDocument();
  });
});

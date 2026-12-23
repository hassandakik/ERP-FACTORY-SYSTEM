/** WhatsApp group pickers in the export settings: agents, containers, transfers, stock report and POS. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { AgentDutyWhatsAppSection } from "@/pages/settings/AgentDutyWhatsAppSection";
import { ContainersWhatsAppSection } from "@/pages/settings/ContainersWhatsAppSection";
import { PosWhatsAppSection } from "@/pages/settings/PosWhatsAppSection";
import { StockReportSection } from "@/pages/settings/StockReportSection";
import { StockTransferExportWhatsAppSection } from "@/pages/settings/StockTransferExportWhatsAppSection";
import { TransferWhatsAppSection } from "@/pages/settings/TransferWhatsAppSection";
import { renderPage, respond } from "../pageHarness";

const chats = [
  { id: "a@g.us", name: "Yard", type: "group" },
  { id: "b@g.us", name: "Office", type: "group" },
  { id: "c@c.us", name: "Someone", type: "user" },
];
const CHATS = "/api/whatsapp/chats";
type Page = ReturnType<typeof renderPage>;
const click = (page: Page, testId: string) => page.user.click(screen.getByTestId(testId));

describe("agent / duty groups", () => {
  const PATH = "/api/git/agent-duty-wa-settings";
  const settings = { groups: { NCA: "a@g.us" }, hasCredentials: true, waEnabled: true };

  it("maps a new agent to a group and saves the whole list", async () => {
    const page = renderPage(<AgentDutyWhatsAppSection />, {
      api: (api) => {
        api.get(PATH, settings);
        api.get(CHATS, chats);
        api.patch(PATH, {});
      },
    });
    expect(screen.getByText("Not set")).toBeInTheDocument();
    await click(page, "button-toggle-agent-duty-wa");
    expect(await screen.findByText("WhatsApp connected and enabled.")).toBeInTheDocument();
    expect(screen.getByText("1 configured")).toBeInTheDocument();
    const name = screen.getByTestId("input-new-agent-name");
    await page.user.type(name, " NCA {Enter}");
    expect(await screen.findByText("Agent already exists")).toBeInTheDocument();
    await page.user.clear(name);
    await page.user.type(name, "Nahli");
    await click(page, "button-add-agent");
    await click(page, "button-pick-group-Nahli");
    await page.user.click(await screen.findByTestId("option-wa-group-Nahli-b@g.us"));
    expect(screen.queryByText("Someone")).toBeNull();
    await click(page, "button-remove-agent-NCA");
    await click(page, "button-save-agent-duty-wa");
    expect(await screen.findByText("Agent Duty WhatsApp settings saved.")).toBeInTheDocument();
    expect(page.sent("PATCH", PATH)).toEqual([{ groups: { Nahli: "b@g.us" } }]);
  });

  it.each([
    [true, "Credentials set but WhatsApp sending is disabled."],
    [false, /WhatsApp not configured/],
  ])("says what is missing (credentials: %s) and why loading or saving failed", async (hasCredentials, text) => {
    const page = renderPage(<AgentDutyWhatsAppSection />, {
      api: (api) => {
        api.get(PATH, { groups: { NCA: "" }, hasCredentials, waEnabled: false });
        api.get(CHATS, respond(502, { message: "Green API is down" }));
        api.patch(PATH, respond(400, { message: "Bad group" }));
      },
    });
    await click(page, "button-toggle-agent-duty-wa");
    expect(await screen.findByText(text)).toBeInTheDocument();
    await click(page, "button-pick-group-NCA");
    expect(await screen.findByText(/Green API is down/)).toBeInTheDocument();
    await click(page, "button-save-agent-duty-wa");
    expect(await screen.findByText(/Bad group/)).toBeInTheDocument();
    await click(page, "button-toggle-agent-duty-wa");
    expect(screen.queryByTestId("button-save-agent-duty-wa")).toBeNull();
  });
});

describe("containers on the way", () => {
  const PATH = "/api/git/containers-wa-settings";
  const saved = {
    groupChatId: "a@g.us",
    scheduleEnabled: false,
    scheduleHour: 8,
    lastSentAt: "2026-05-01T08:00:00Z",
    hasCredentials: true,
    waEnabled: true,
  };

  it("changes the group and the daily hour, then sends a test", async () => {
    const page = renderPage(<ContainersWhatsAppSection />, {
      api: (api) => {
        api.get(PATH, saved);
        api.get(CHATS, chats);
        api.patch(PATH, {});
        api.post("/api/git/send-containers-whatsapp", {});
      },
    });
    await click(page, "button-toggle-containers-wa");
    expect(await screen.findByText(/^Last sent:/)).toBeInTheDocument();
    await click(page, "button-clear-containers-wa-group");
    expect(screen.getByTestId("button-test-containers-wa")).toBeDisabled();
    await click(page, "button-load-containers-wa-chats");
    await page.user.click(await screen.findByTestId("option-wa-group-b@g.us"));
    await click(page, "switch-containers-wa-schedule");
    await click(page, "select-containers-wa-hour");
    await page.user.click(await screen.findByRole("option", { name: "17:00" }));
    await click(page, "button-save-containers-wa");
    expect(await screen.findByText("Containers WhatsApp settings saved.")).toBeInTheDocument();
    expect(page.sent("PATCH", PATH)).toEqual([{ groupChatId: "b@g.us", scheduleEnabled: true, scheduleHour: 17 }]);
    await click(page, "button-test-containers-wa");
    expect(await screen.findByText(/sent to the configured group/)).toBeInTheDocument();
  });

  it("reports refusals and an account without groups", async () => {
    const answers = [respond(502, { message: "Chats are down" }), []];
    const page = renderPage(<ContainersWhatsAppSection />, {
      api: (api) => {
        api.get(PATH, saved);
        api.get(CHATS, () => answers.shift());
        api.patch(PATH, respond(400, { message: "Save refused" }));
        api.post("/api/git/send-containers-whatsapp", respond(400, { message: "Send refused" }));
      },
    });
    await click(page, "button-toggle-containers-wa");
    await page.user.click(await screen.findByTestId("button-test-containers-wa"));
    expect(await screen.findByText(/Send refused/)).toBeInTheDocument();
    await click(page, "button-save-containers-wa");
    expect(await screen.findByText(/Save refused/)).toBeInTheDocument();
    await click(page, "button-load-containers-wa-chats");
    expect(await screen.findByText(/Chats are down/)).toBeInTheDocument();
    await click(page, "button-load-containers-wa-chats");
    expect(await screen.findByText(/No groups found/)).toBeInTheDocument();
  });

  it.each([
    [true, /WhatsApp sending is disabled/],
    [false, /WhatsApp not configured/],
  ])("explains why nothing can be sent (credentials: %s)", async (hasCredentials, text) => {
    const page = renderPage(<ContainersWhatsAppSection />, {
      api: (api) => api.get(PATH, { ...saved, hasCredentials, waEnabled: false }),
    });
    await click(page, "button-toggle-containers-wa");
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.getByTestId("button-test-containers-wa")).toBeDisabled();
  });
});

describe("stock transfers", () => {
  const PATH = "/api/git/transfer-wa-settings";
  const settings = {
    companies: [
      { companyId: 4, companyName: "GC", groupChatId: "a@g.us" },
      { companyId: 5, companyName: "Kolwezi", groupChatId: "" },
    ],
    hasCredentials: true,
    waEnabled: true,
  };
  const locations = [
    { id: 11, name: "Main", transferWaGroupChatId: "a@g.us" },
    { id: 12, name: "Warehouse", transferWaGroupChatId: null },
  ];

  function open(overrides: { chats?: () => unknown; save?: unknown } = {}) {
    return renderPage(<TransferWhatsAppSection />, {
      api: (api) => {
        api.get(PATH, settings);
        api.get("/api/locations", locations);
        api.get(CHATS, overrides.chats ?? chats);
        api.patch(/^\/api\/locations\/\d+$/, overrides.save ?? { id: 12 });
        api.patch(/^\/api\/git\/transfer-wa-settings\/\d+$/, overrides.save ?? {});
      },
    });
  }

  it("sets and clears the group of a destination", async () => {
    const page = open();
    await click(page, "button-toggle-transfer-wa");
    expect(await screen.findByText("1 location configured")).toBeInTheDocument();
    await click(page, "button-set-loc-transfer-wa-12");
    const dialog = within(await screen.findByRole("dialog"));
    await page.user.type(dialog.getByTestId("input-loc-transfer-chat-search"), "zzz");
    expect(await dialog.findByText("No groups match your search.")).toBeInTheDocument();
    await page.user.clear(dialog.getByTestId("input-loc-transfer-chat-search"));
    await page.user.click(await dialog.findByTestId("option-loc-transfer-chat-b@g.us"));
    await page.user.click(dialog.getByTestId("button-save-loc-transfer-wa"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await click(page, "button-clear-loc-transfer-wa-11");
    await waitFor(() =>
      expect(page.sent("PATCH", /^\/api\/locations\//)).toEqual([
        { name: "Warehouse", transferWaGroupChatId: "b@g.us" },
        { name: "Main", transferWaGroupChatId: null },
      ])
    );
  });

  it("loads the groups again when refreshed", async () => {
    let known = chats.slice(0, 1);
    const page = open({ chats: () => known });
    await click(page, "button-toggle-transfer-wa");
    await page.user.click(await screen.findByTestId("button-set-loc-transfer-wa-12"));
    await screen.findByTestId("option-loc-transfer-chat-a@g.us");
    known = chats;
    await click(page, "button-refresh-loc-transfer-chats");
    expect(await screen.findByTestId("option-loc-transfer-chat-b@g.us")).toBeInTheDocument();
    await click(page, "option-loc-transfer-no-group");
    await click(page, "button-cancel-loc-transfer-wa");
    expect(page.writes()).toEqual([]);
  });

  it("changes the fallback group of a company", async () => {
    const page = open();
    await click(page, "button-toggle-transfer-wa");
    await page.user.click(await screen.findByTestId("button-load-transfer-wa-chats-5"));
    await page.user.click(await screen.findByTestId("option-transfer-wa-group-5-b@g.us"));
    await click(page, "button-save-transfer-wa-5");
    expect(await screen.findByText("Transfer WA group updated for company.")).toBeInTheDocument();
    await click(page, "button-clear-transfer-wa-group-4");
    await click(page, "button-save-transfer-wa-4");
    await waitFor(() => expect(page.sent("PATCH", `${PATH}/4`)).toEqual([{ groupChatId: "" }]));
    expect(page.sent("PATCH", `${PATH}/5`)).toEqual([{ groupChatId: "b@g.us" }]);
  });

  it("shows why groups could not be loaded or saved", async () => {
    const page = open({
      chats: () => respond(502, { message: "Chats are down" }),
      save: respond(403, { message: "Not your company" }),
    });
    await click(page, "button-toggle-transfer-wa");
    await page.user.click(await screen.findByTestId("button-load-transfer-wa-chats-4"));
    expect(await screen.findByText(/Chats are down/)).toBeInTheDocument();
    expect(screen.getByText(/No groups found/)).toBeInTheDocument();
    await click(page, "button-save-transfer-wa-4");
    expect(await screen.findByText(/Not your company/)).toBeInTheDocument();
  });
});

describe("stock and net position report", () => {
  const PATH = "/api/whatsapp/stock-settings";
  const base = {
    companyId: 4,
    recipientId: 9,
    autoSend: true,
    enabled: true,
    frequency: "weekly",
    sendHour: 0,
    sendDayOfWeek: 3,
    lastSentAt: "2026-05-01T08:00:00Z",
  };
  function open(cfg: unknown, answer?: unknown) {
    return renderPage(<StockReportSection />, {
      api: (api) => {
        api.get("/api/companies", [
          { id: 4, name: "GC" },
          { id: 5, name: "Kolwezi" },
        ]);
        api.get("/api/whatsapp/recipients", [
          { id: 9, chatId: "a", name: "Yard", isGroup: true, active: true },
          { id: 10, chatId: "b", name: "Old", isGroup: true, active: false },
        ]);
        api.get(PATH, cfg);
        api.put(PATH, answer ?? {});
        api.post("/api/whatsapp/send-stock-report", answer ?? { message: "2 files sent to Yard" });
      },
    });
  }

  it("shows the saved schedule, changes it and repeats what the server sent", async () => {
    const page = open(base);
    await click(page, "button-stock-report-section-toggle");
    expect(await screen.findByText("Every Wednesday at 12:00 AM EST")).toBeInTheDocument();
    await click(page, "select-stock-day");
    await page.user.click(await screen.findByRole("option", { name: "Friday" }));
    await click(page, "select-stock-hour");
    await page.user.click(await screen.findByRole("option", { name: "3:00 PM" }));
    expect(screen.getByText("Sends every Friday at 3:00 PM EST")).toBeInTheDocument();
    await click(page, "button-stock-save");
    await waitFor(() =>
      expect(page.sent("PUT", PATH)).toEqual([
        {
          companyId: 4,
          recipientId: 9,
          frequency: "weekly",
          sendHour: 15,
          sendDayOfWeek: 5,
          autoSend: true,
          enabled: true,
        },
      ])
    );
    await click(page, "button-stock-send-now");
    expect(await screen.findByText("2 files sent to Yard")).toBeInTheDocument();
    expect(page.sent("POST", "/api/whatsapp/send-stock-report")).toEqual([{ companyId: 4, recipientId: 9 }]);
  });

  it("needs a company and an active group before anything can be sent", async () => {
    const page = open({
      ...base,
      companyId: null,
      recipientId: null,
      autoSend: false,
      frequency: "daily",
      lastSentAt: null,
    });
    await click(page, "button-stock-report-section-toggle");
    expect(await screen.findByText("Select a company and group first.")).toBeInTheDocument();
    await click(page, "select-stock-company");
    await page.user.click(await screen.findByRole("option", { name: "Kolwezi" }));
    await click(page, "select-stock-recipient");
    expect(screen.queryByRole("option", { name: "Old" })).toBeNull();
    await page.user.click(await screen.findByRole("option", { name: "Yard" }));
    expect(screen.getByText(/^Sends every day at/)).toBeInTheDocument();
    await click(page, "select-stock-frequency");
    await page.user.click(await screen.findByRole("option", { name: /Monthly/ }));
    expect(screen.getByText(/^Sends on the 1st of each month/)).toBeInTheDocument();
    await click(page, "switch-stock-auto-send");
    await waitFor(() =>
      expect(page.sent("PUT", PATH)).toMatchObject([
        { companyId: 5, recipientId: 9, frequency: "monthly", autoSend: true, enabled: true },
      ])
    );
  });

  it("reports a refused save and a refused send", async () => {
    const page = open(base, respond(400, { message: "Recipient is inactive" }));
    await click(page, "button-stock-report-section-toggle");
    await waitFor(() => expect(screen.getByTestId("button-stock-save")).toBeEnabled());
    await click(page, "button-stock-save");
    expect(await screen.findByText("Save failed")).toBeInTheDocument();
    await click(page, "button-stock-send-now");
    expect(await screen.findByText("Send failed")).toBeInTheDocument();
  });
});

describe("transfer exports", () => {
  // The approval form below the groups has its own tests; here it only has to load.
  const APPROVAL = "/api/stock-transfer-order/wa-approval/settings";
  const approval = {
    settings: { enabled: false, approvalGroupChatId: "", authorizedPhoneE164: "" },
    connected: true,
    webhookConfigured: true,
    executionEnabled: true,
    deliveryEnabled: true,
    canConfigure: false,
    groups: [],
    destinations: [],
  };
  const PATH = "/api/stock-transfer-order/whatsapp-groups";
  it("links a group under its own label and removes one after confirming", async () => {
    const page = renderPage(<StockTransferExportWhatsAppSection />, {
      confirmHost: true,
      api: (api) => {
        api.get(APPROVAL, approval);
        api.get(PATH, { connected: true, groups: [{ id: 3, name: "Yard", chatId: "a@g.us" }] });
        api.get(CHATS, chats);
        api.post(PATH, { id: 4 });
        api.delete(`${PATH}/3`, {});
      },
    });
    await screen.findByText("WhatsApp connected");
    await click(page, "transfer-export-load-wa-groups");
    await waitFor(() => expect(page.api.callsTo("GET", CHATS)).toHaveLength(1));
    await click(page, "transfer-export-select-wa-group");
    await page.user.click(await screen.findByRole("option", { name: "Office" }));
    await page.user.type(screen.getByTestId("transfer-export-group-label"), " team");
    await click(page, "transfer-export-save-wa-group");
    expect(await screen.findByText("WhatsApp group saved")).toBeInTheDocument();
    expect(page.sent("POST", PATH)).toEqual([{ chatId: "b@g.us", name: "Office team" }]);
    await page.user.click(screen.getByTitle("Remove Yard"));
    await page.user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: /remove|delete|confirm/i })
    );
    expect(await screen.findByText("WhatsApp group removed")).toBeInTheDocument();
  });

  it("says when groups cannot be read", async () => {
    renderPage(<StockTransferExportWhatsAppSection />, {
      api: (api) => {
        api.get(APPROVAL, approval);
        api.get(PATH, respond(500, { message: "x" }));
      },
    });
    expect(await screen.findByText(/Unable to load groups/)).toBeInTheDocument();
    expect(screen.getByTestId("transfer-export-load-wa-groups")).toBeDisabled();
  });
});

describe("POS WhatsApp groups", () => {
  const SETTINGS = "/api/whatsapp/settings/pos";
  const STATE = "/api/whatsapp/instance-state/pos";
  const POS_CHATS = "/api/whatsapp/chats/pos";
  function open(state = "authorized", overrides: { settings?: unknown; chats?: unknown; save?: unknown } = {}) {
    return renderPage(<PosWhatsAppSection />, {
      api: (api) => {
        api.get(
          SETTINGS,
          overrides.settings ?? { instanceId: "71", apiToken: "tok", enabled: true, hasCredentials: true }
        );
        api.get("/api/locations", [
          { id: 11, name: "Main", whatsappGroupChatId: "a@g.us" },
          { id: 12, name: "Warehouse", whatsappGroupChatId: null },
        ]);
        api.get(STATE, { state });
        api.get(POS_CHATS, overrides.chats ?? chats);
        api.put(SETTINGS, overrides.save ?? {});
        api.patch(/^\/api\/locations\/\d+$/, ({ body }) => overrides.save ?? { ...Object(body), name: "Warehouse" });
      },
    });
  }

  it.each([
    ["authorized", "Authorized"],
    ["sleepMode", /Sleeping/],
    ["notAuthorized", /scan QR code/],
    ["blocked", "WhatsApp blocked"],
    ["suspended", "Sending suspended"],
    ["invalidCredentials", "Invalid API credentials"],
    ["yellowCard", /account at risk/],
    ["starting", /Starting up/],
    ["notConfigured", "Not configured"],
    ["something-new", "Unknown"],
  ])("names the instance state %s", async (state, text) => {
    const page = open(state);
    await page.user.click(await screen.findByTestId("button-check-instance-state"));
    await waitFor(() => expect(screen.getByTestId("badge-instance-state")).toHaveTextContent(text));
    await click(page, "button-check-instance-state");
    await waitFor(() => expect(page.api.callsTo("GET", STATE)).toHaveLength(2));
  });

  it("saves changed credentials and says why a save failed", async () => {
    const page = open("authorized", { save: respond(400, { message: "Instance not found" }) });
    await waitFor(() => expect(screen.getByTestId("input-pos-instance-id")).toHaveValue("71"));
    expect(screen.getByTestId("button-save-pos-creds")).toBeDisabled();
    await page.user.type(screen.getByTestId("input-pos-instance-id"), "2");
    await page.user.type(screen.getByTestId("input-pos-api-token"), "en");
    await click(page, "button-toggle-token-visibility");
    expect(screen.getByTestId("input-pos-api-token")).toHaveAttribute("type", "text");
    await click(page, "switch-pos-wa-enabled");
    await click(page, "button-save-pos-creds");
    expect(await screen.findByText(/Instance not found/)).toBeInTheDocument();
    expect(page.sent("PUT", SETTINGS)).toEqual([{ instanceId: "712", apiToken: "token", enabled: false }]);
    expect(screen.getByTestId("input-pos-instance-id")).toHaveValue("712");
  });

  it("links a location to a group", async () => {
    const page = open();
    expect(await screen.findByTestId("badge-configured-count")).toHaveTextContent("1 of 2 configured");
    await click(page, "button-set-group-12");
    await page.user.type(await screen.findByTestId("input-chat-search"), "off");
    await page.user.click(await screen.findByTestId("option-chat-b@g.us"));
    expect(screen.queryByTestId("option-chat-a@g.us")).toBeNull();
    await click(page, "button-save-wa-group");
    expect(await screen.findByText(/will now receive shift reports/)).toBeInTheDocument();
    expect(page.sent("PATCH", "/api/locations/12")).toEqual([{ name: "Warehouse", whatsappGroupChatId: "b@g.us" }]);
  });

  it("explains a group list that failed to load", async () => {
    const page = open("authorized", { chats: respond(502, { message: "Instance offline" }) });
    await page.user.click(await screen.findByTestId("button-set-group-12"));
    expect(await screen.findByText(/Could not load WhatsApp groups: .*Instance offline/)).toBeInTheDocument();
    await click(page, "button-refresh-chats");
    await waitFor(() => expect(page.api.callsTo("GET", POS_CHATS)).toHaveLength(2));
    await click(page, "button-cancel-wa-group");
    expect(page.writes()).toEqual([]);
  });
});

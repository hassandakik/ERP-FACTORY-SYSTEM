/**
 * Stock Transfer Order WhatsApp approval settings and the Send to WhatsApp
 * dialog, rendered:
 * - saved MAIN credentials are told apart from provider authorization, and a
 *   rejected credential is named; "Check main WhatsApp" re-reads the state;
 * - the webhook check runs only on request, reads (never writes) provider
 *   settings and reports the callback bearer, incoming/outgoing notifications
 *   and the self-approval mode;
 * - the approval group, authorized phone and destination recipients are saved
 *   to their endpoints, and only administrators may edit them;
 * - the dialog keeps the ordinary Excel send and offers Request Approval as a
 *   second tab inside the same Stock Transfer Order WhatsApp dialog.
 */
import React from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  calls: [] as Array<[string, string, unknown]>,
  mainState: "authorized",
  canConfigure: true,
}));
vi.mock("@/contexts/CompanyContext", () => ({ useCompany: () => ({ selectedCompany: { id: 5, role: "Admin" } }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/lib/queryClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/queryClient")>()),
  apiRequest: mocks.apiRequest,
}));
vi.mock("@/pages/stock-transfer-order/StockTransferOrderApprovalRequestPanel", () => ({
  StockTransferOrderApprovalRequestPanel: () => <div data-testid="sto-wa-approval-request" />,
}));

import { StockTransferOrderApprovalSettings } from "@/pages/settings/StockTransferOrderApprovalSettings";
import { SendStockTransferWhatsAppDialog } from "@/pages/stock-transfer-order/SendStockTransferWhatsAppDialog";

const BASE = "/api/stock-transfer-order/wa-approval";

function respond(url: string): unknown {
  if (url === `${BASE}/settings`)
    return {
      settings: { enabled: true, approvalGroupChatId: "1203@g.us", authorizedPhoneE164: "+243810000777" },
      connected: true,
      webhookConfigured: true,
      executionEnabled: true,
      deliveryEnabled: true,
      canConfigure: mocks.canConfigure,
      groups: [{ id: 1, name: "Approvers", chatId: "1203@g.us" }],
      destinations: [{ id: 9, name: "Depot", chatId: "243810000777@c.us", enabled: true }],
    };
  if (url === "/api/whatsapp/instance-state/main") return { state: mocks.mainState };
  if (url === `${BASE}/webhook-readiness`)
    return {
      ready: true,
      mainConfigured: true,
      providerChecked: true,
      webhookUrlConfigured: true,
      endpointMatches: true,
      webhookHost: "erp.example",
      tokenMatches: true,
      incomingWebhookEnabled: true,
      outgoingPhoneWebhookEnabled: true,
      selfApprovalAccount: true,
      expectedPath: `${BASE}/webhook`,
      message: "Webhook is ready.",
    };
  if (url === "/api/stock-transfer-order/whatsapp-groups")
    return { groups: [{ id: 1, name: "Approvers", chatId: "1203@g.us" }], connected: true };
  return {};
}

beforeEach(() => {
  mocks.mainState = "authorized";
  mocks.canConfigure = true;
  mocks.calls.length = 0;
  mocks.apiRequest.mockImplementation(async (method: string, url: string, body?: unknown) => {
    mocks.calls.push([method, url, body]);
    return { json: async () => (method === "GET" ? respond(url) : { ok: true }) };
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const wrap = (ui: React.ReactElement) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      {ui}
    </QueryClientProvider>
  );
const gets = (url: string) => mocks.calls.filter(([method, u]) => method === "GET" && u === url).length;

describe("STO WhatsApp approval settings", () => {
  it("tells saved credentials apart from authorization and re-checks the MAIN account on request", async () => {
    const user = userEvent.setup();
    mocks.mainState = "invalidCredentials";
    wrap(<StockTransferOrderApprovalSettings />);
    expect(await screen.findByText("Main credentials saved")).toBeInTheDocument();
    expect(await screen.findByText("Main credentials rejected (401/403)")).toBeInTheDocument();
    expect(screen.getByText("Final Excel delivery worker enabled")).toBeInTheDocument();
    const before = gets("/api/whatsapp/instance-state/main");
    mocks.mainState = "authorized";
    await user.click(screen.getByTestId("sto-wa-check-main-connection"));
    await waitFor(() => expect(gets("/api/whatsapp/instance-state/main")).toBe(before + 1));
    await waitFor(() => expect(screen.queryByText("Main credentials rejected (401/403)")).not.toBeInTheDocument());
  });

  it("checks the provider webhook only on request and only reads its settings", async () => {
    const user = userEvent.setup();
    wrap(<StockTransferOrderApprovalSettings />);
    await screen.findByText("Main credentials saved");
    expect(gets(`${BASE}/webhook-readiness`)).toBe(0);
    await user.click(screen.getByTestId("sto-wa-verify-green-webhook"));
    const results = await screen.findByTestId("sto-wa-webhook-results");
    expect(results).toHaveTextContent("Callback bearer: Matches ERP");
    expect(results).toHaveTextContent("Outgoing phone notifications: Enabled");
    expect(results).toHaveTextContent("Yes (outgoing phone notifications required)");
    expect(mocks.calls.filter(([method]) => method !== "GET")).toEqual([]);
  });

  it("saves the approval group, phone and destination recipient for administrators only", async () => {
    const user = userEvent.setup();
    wrap(<StockTransferOrderApprovalSettings />);
    const phone = await screen.findByTestId("sto-wa-authorized-phone");
    await waitFor(() => expect(phone).toHaveValue("+243810000777"));
    await user.clear(phone);
    await user.type(phone, " +243810000999 ");
    await user.click(screen.getByTestId("sto-wa-save-settings"));
    await waitFor(() =>
      expect(mocks.calls).toContainEqual([
        "PUT",
        `${BASE}/settings`,
        { enabled: true, approvalGroupChatId: "1203@g.us", authorizedPhoneE164: "+243810000999" },
      ])
    );
    expect(screen.getByText("Destination WhatsApp recipients")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save recipient" }));
    await waitFor(() =>
      expect(mocks.calls).toContainEqual([
        "PUT",
        `${BASE}/destinations/9`,
        { chatId: "243810000777@c.us", enabled: true },
      ])
    );

    cleanup();
    mocks.canConfigure = false;
    wrap(<StockTransferOrderApprovalSettings />);
    await waitFor(() => expect(screen.getByTestId("sto-wa-authorized-phone")).toBeDisabled());
    expect(screen.getByTestId("sto-wa-save-settings")).toBeDisabled();
  });
});

describe("STO Send to WhatsApp dialog", () => {
  it("keeps the Excel send and offers Request Approval as a second tab", async () => {
    const user = userEvent.setup();
    const model = {
      locations: [{ id: 9, name: "Depot" }],
      destinationLocationId: 9,
      transferDate: new Date("2026-11-01"),
      orderItems: [{ stockItemName: "Sacks", sourceLocationName: "Yard", quantity: "5" }],
    } as React.ComponentProps<typeof SendStockTransferWhatsAppDialog>["model"];
    wrap(<SendStockTransferWhatsAppDialog model={model} open onOpenChange={vi.fn()} />);
    expect(await screen.findByTestId("transfer-wa-send-selected")).toBeInTheDocument();
    expect(screen.queryByTestId("sto-wa-approval-request")).not.toBeInTheDocument();
    await user.click(screen.getByTestId("sto-wa-tab-request-approval"));
    expect(screen.getByTestId("sto-wa-approval-request")).toBeInTheDocument();
    expect(screen.queryByTestId("transfer-wa-send-selected")).not.toBeInTheDocument();
    await user.click(screen.getByTestId("sto-wa-tab-manual"));
    expect(screen.getByTestId("transfer-wa-send-selected")).toBeInTheDocument();
  });
});

/**
 * The Stock Transfer Order "Request Approval" panel, rendered: the open order is
 * pre-selected, "Select all eligible" never takes a reserved order, a request
 * posts the destination and the chosen orders once; sending is blocked while
 * the MAIN WhatsApp credentials are rejected (POS authorization does not
 * count); recent batches show the reviewer and the two delivery states, and
 * only undecided batches can be cancelled; an administrator enrols older orders
 * with an explicit acknowledgement; and the delivery review shows the provider
 * evidence and records a manual verification only after every check is ticked.
 */
import React from "react";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  confirmAction: vi.fn(async () => true),
  mainState: "authorized",
  posted: [] as Array<[string, unknown]>,
}));
vi.mock("@/contexts/CompanyContext", () => ({ useCompany: () => ({ selectedCompany: { id: 5, role: "Admin" } }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/components/ConfirmHost", () => ({ confirmAction: mocks.confirmAction }));
vi.mock("@/lib/queryClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/queryClient")>()),
  apiRequest: mocks.apiRequest,
}));

import { StockTransferOrderApprovalRequestPanel } from "@/pages/stock-transfer-order/StockTransferOrderApprovalRequestPanel";

const BASE = "/api/stock-transfer-order/wa-approval";
const settings = {
  settings: { enabled: true, approvalGroupChatId: "1203@g.us", authorizedPhoneE164: "+243810000777" },
  connected: true,
  webhookConfigured: true,
  executionEnabled: true,
  deliveryEnabled: true,
  canConfigure: true,
  destinations: [{ id: 9, name: "Depot", chatId: "243810000777@c.us", enabled: true }],
};
const recent = {
  batches: [
    {
      id: 41,
      batchKey: "K41",
      destinationName: "Depot",
      orderCount: 2,
      revisionCount: 3,
      status: "approved",
      requestedAt: "2026-11-01T10:00:00Z",
      reviewedAt: "2026-11-01T10:05:00Z",
      reviewedByPhone: "+243810000777",
      deliveries: [
        { recipientKind: "approval_group", status: "accepted", attemptCount: 1, acceptedAt: null, lastError: null },
        { recipientKind: "destination", status: "uncertain", attemptCount: 1, acceptedAt: null, lastError: null },
      ],
    },
    {
      id: 42,
      batchKey: "K42",
      destinationName: "Depot",
      orderCount: 1,
      revisionCount: 1,
      status: "requested",
      requestedAt: "2026-11-02T10:00:00Z",
      reviewedAt: null,
      reviewedByPhone: null,
    },
  ],
};
const review = {
  batch: {
    id: 41,
    batchKey: "K41",
    status: "approved",
    destinationName: "Depot",
    requestMessageId: "R1",
    reviewedAt: null,
  },
  deliveries: [
    {
      id: 1,
      recipientKind: "approval_group",
      recipientChatId: "1203@g.us",
      status: "accepted",
      attemptCount: 1,
      manualRetryCount: 0,
      providerMessageId: "BAE5GROUP",
      workbookSha256: "a".repeat(64),
      filename: "orders.xlsx",
      acceptedAt: null,
      updatedAt: null,
      lastError: null,
    },
    {
      id: 2,
      recipientKind: "destination",
      recipientChatId: "243810000777@c.us",
      status: "uncertain",
      attemptCount: 1,
      manualRetryCount: 1,
      providerMessageId: null,
      workbookSha256: "a".repeat(64),
      filename: "orders.xlsx",
      acceptedAt: null,
      updatedAt: null,
      lastError: "Upload timed out",
    },
  ],
  events: [{ id: 5, eventType: "delivery_uncertain", occurredAt: "2026-11-01T10:06:00Z", details: {} }],
  workbook: { filename: "orders.xlsx", snapshotSha256: "b".repeat(64), workbookSha256: "a".repeat(64) },
  deliveryEnabled: true,
};

function respond(url: string): unknown {
  if (url === `${BASE}/settings`) return settings;
  if (url === "/api/whatsapp/instance-state/main") return { state: mocks.mainState };
  if (url.startsWith(`${BASE}/eligible`))
    return {
      orders: [
        { transferId: 101, voucherNumber: "STO-101", pendingRevisions: 2, reserved: false },
        { transferId: 102, voucherNumber: "STO-102", pendingRevisions: 1, reserved: false },
        { transferId: 103, voucherNumber: "STO-103", pendingRevisions: 4, reserved: true },
      ],
    };
  if (url.startsWith(`${BASE}/legacy`))
    return { orders: [{ transferId: 201, voucherNumber: "STO-OLD", pendingRevisions: 1, reserved: false }] };
  if (url === `${BASE}/recent`) return recent;
  if (url === `${BASE}/requests/41/deliveries`) return review;
  return {};
}

beforeEach(() => {
  mocks.mainState = "authorized";
  mocks.posted.length = 0;
  mocks.apiRequest.mockImplementation(async (method: string, url: string, body?: unknown) => {
    if (method !== "GET") mocks.posted.push([url, body]);
    const payload =
      method === "POST" && url === `${BASE}/requests`
        ? { ok: true, batchId: 77, batchKey: "K77", message: "Approval request sent." }
        : method === "GET"
          ? respond(url)
          : { ok: true };
    return { json: async () => payload };
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // The panel reads only the destination and the open transfer's id.
  const model = { destinationLocationId: 9, existingTransfer: { id: 101 } } as React.ComponentProps<
    typeof StockTransferOrderApprovalRequestPanel
  >["model"];
  render(
    <QueryClientProvider client={client}>
      <StockTransferOrderApprovalRequestPanel model={model} open />
    </QueryClientProvider>
  );
}

describe("STO WhatsApp Request Approval panel", () => {
  it("pre-selects the open order, never selects a reserved one and sends the chosen orders once", async () => {
    const user = userEvent.setup();
    mount();
    expect(await screen.findByText("Already in batch")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("1 orders · 2 pending revisions")).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "Select all eligible" }));
    expect(screen.getByText("2 orders · 3 pending revisions")).toBeInTheDocument();

    const send = screen.getByTestId("sto-wa-send-approval-request");
    await waitFor(() => expect(send).toBeEnabled());
    await user.click(send);
    expect(await screen.findByText("Approval request sent.")).toBeInTheDocument();
    expect(mocks.posted).toEqual([[`${BASE}/requests`, { destinationLocationId: 9, transferIds: [101, 102] }]]);
    expect(send).toBeDisabled();
  });

  it("blocks sending while the MAIN credentials are rejected; POS authorization does not count", async () => {
    mocks.mainState = "invalidCredentials";
    mount();
    await waitFor(() =>
      expect(screen.getByTestId("sto-wa-main-authorization-warning")).toHaveTextContent(
        "POS authorization does not count"
      )
    );
    await screen.findByText("Already in batch");
    expect(screen.getByTestId("sto-wa-send-approval-request")).toBeDisabled();
  });

  it("shows the reviewer and both delivery states, and cancels only an undecided batch", async () => {
    const user = userEvent.setup();
    mount();
    expect(await screen.findByText(/Approved by WhatsApp \+243810000777/)).toBeInTheDocument();
    expect(screen.getByText(/Accepted by GREEN API/)).toBeInTheDocument();
    expect(screen.getByText(/Outcome unknown — verify in WhatsApp/)).toBeInTheDocument();
    const cancels = screen.getAllByRole("button", { name: /Cancel/ });
    expect(cancels).toHaveLength(1);
    await user.click(cancels[0]);
    await waitFor(() => expect(mocks.posted.map(([url]) => url)).toEqual([`${BASE}/requests/42/cancel`]));
  });

  it("enrols older orders only with an explicit acknowledgement", async () => {
    const user = userEvent.setup();
    mount();
    const older = await screen.findByText(/STO-OLD/);
    await user.click(within(older.closest("label") as HTMLElement).getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Enable 1 older orders" }));
    await waitFor(() =>
      expect(mocks.posted).toContainEqual([
        `${BASE}/enroll-legacy`,
        { destinationLocationId: 9, transferIds: [201], acknowledge: true },
      ])
    );
    expect(mocks.confirmAction).toHaveBeenCalledWith(
      expect.objectContaining({ title: expect.stringContaining("Inventory and vouchers remain unchanged") })
    );
  });

  it("reviews deliveries with their evidence and records a verification only after every check", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(await screen.findByTestId("sto-wa-review-batch-41"));
    const reconciliation = await screen.findByTestId("sto-wa-delivery-reconciliation");
    expect(within(reconciliation).getByText(/Provider ID: BAE5GROUP/)).toBeInTheDocument();
    expect(within(reconciliation).getByText(/Manual retries: 1\/3/)).toBeInTheDocument();
    expect(within(reconciliation).getByText("Delivery evidence history")).toBeInTheDocument();
    expect(within(reconciliation).queryByTestId("sto-wa-reconcile-approval_group")).not.toBeInTheDocument();

    await user.click(within(reconciliation).getByTestId("sto-wa-reconcile-destination"));
    const confirm = screen.getByTestId("sto-wa-confirm-reconciliation");
    await user.type(screen.getByTestId("sto-wa-review-evidence"), "Found orders.xlsx in the Depot chat today.");
    await user.click(screen.getByLabelText("I checked the exact WhatsApp recipient chat and batch filename."));
    await user.click(screen.getByLabelText("I checked GREEN API message history for this recipient."));
    expect(confirm).toBeDisabled();
    await user.click(screen.getByLabelText("I verified the exact approved Excel is in this WhatsApp chat."));
    await user.click(confirm);
    await waitFor(() =>
      expect(mocks.posted).toContainEqual([
        `${BASE}/requests/41/deliveries/destination/reconcile`,
        {
          action: "verify_delivered",
          expectedStatus: "uncertain",
          reason: "Found orders.xlsx in the Depot chat today.",
          checkedWhatsApp: true,
          checkedProvider: true,
          confirmedDelivered: true,
          confirmedNotDelivered: false,
          acknowledgeDuplicateRisk: false,
        },
      ])
    );
  });
});

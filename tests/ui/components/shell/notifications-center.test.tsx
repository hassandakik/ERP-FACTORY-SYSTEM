/**
 * The bell: unread and history lists, opening a record, and deciding on another
 * company's payment requests. Approving posts a receipt voucher, so the exact request is checked.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { NotificationsCenter } from "@/components/NotificationsCenter";
import type { ICRequest, NotificationItem } from "@/components/useNotificationsCenterStateTypes";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";

function notice(overrides: Partial<NotificationItem> & Pick<NotificationItem, "id">): NotificationItem {
  return {
    eventType: "ERP_VOUCHER_POSTED",
    title: `Notice ${overrides.id}`,
    message: "A voucher was posted",
    entityType: "voucher",
    entityId: 9,
    triggeredByUserId: "u2",
    triggeredByUsername: "sara",
    companyId: 1,
    companyName: "Harness Trading",
    isRead: false,
    readAt: null,
    createdAt: "2026-06-15T10:00:00.000Z",
    ...overrides,
  };
}

function request(overrides: Partial<ICRequest> & Pick<ICRequest, "id">): ICRequest {
  return {
    fromCompanyName: "North Branch",
    destCompanyName: "Harness Trading",
    destCompanyId: 1,
    fromVoucherNumber: "PV-10",
    fromVoucherDate: "2026-06-14",
    amount: "1250.00",
    description: "June settlement",
    status: "pending",
    createdAt: "2026-06-14T10:00:00.000Z",
    approvedByUsername: null,
    approvedAt: null,
    dismissNote: null,
    linkDestLedgerAccountId: 70,
    linkDestLedgerName: "Due to North Branch",
    chosenAccountName: null,
    destVoucherId: null,
    ...overrides,
  };
}

const REQUESTS = [request({ id: 5 }), request({ id: 6, amount: "80.00", description: null })];

function bell(options: RenderPageOptions = {}) {
  return renderPage(<NotificationsCenter />, {
    ...options,
    api: (api) => {
      api.get("/api/notifications/unread-count", { count: 2 });
      api.get("/api/intercompany-requests/pending-count", { count: 2 });
      api.get("/api/notifications", [
        notice({ id: 12 }),
        notice({
          id: 11,
          eventType: "TICKET_CREATED",
          entityType: "support_ticket",
          entityId: 44,
          title: "New ticket",
        }),
      ]);
      api.get("/api/intercompany-requests", REQUESTS);
      api.get("/api/ledger-accounts", [
        { id: 70, name: "Due to North Branch", companyId: 1 },
        { id: 71, name: "Main bank", companyId: 1 },
      ]);
      api.post("/api/notifications/12/read", { ok: true });
      api.post("/api/notifications/11/read", { ok: true });
      api.post("/api/notifications/read-all", { ok: true });
      options.api?.(api);
    },
  });
}

async function openTab(page: ReturnType<typeof bell>, name?: RegExp) {
  await page.user.click(await screen.findByRole("button", { name: "Notifications, 4 unread" }));
  if (name) await page.user.click(await screen.findByRole("tab", { name }));
}

describe("Notifications", () => {
  it("marks one or all as read", async () => {
    const page = bell();
    await openTab(page);

    const row = await screen.findByTestId("notif-item-12");
    expect(row).toHaveTextContent("Notice 12");
    expect(row).toHaveTextContent("Voucher");
    expect(row).toHaveTextContent("by sara");
    await page.user.click(within(row).getByRole("button", { name: "Mark read" }));
    await waitFor(() => expect(page.sent("POST", "/api/notifications/12/read")).toEqual([{}]));

    await page.user.click(screen.getByRole("button", { name: "Mark all read" }));
    expect(await screen.findByText("All notifications marked as read")).toBeInTheDocument();
    expect(page.sent("POST", "/api/notifications/read-all")).toEqual([{}]);
  });

  it("opens the record and marks the notice read", async () => {
    const page = bell();
    await openTab(page);
    await page.user.click(
      within(await screen.findByTestId("notif-item-11")).getByRole("button", { name: "Go to record" })
    );
    expect(page.path()).toBe("/tickets?ticketId=44");
    await waitFor(() => expect(page.sent("POST", "/api/notifications/11/read")).toEqual([{}]));
    expect(screen.queryByTestId("popover-notifications")).not.toBeInTheDocument();
  });

  it("pages through history and filters by area", async () => {
    const all = Array.from({ length: 40 }, (_, index) => notice({ id: 100 - index, isRead: true }));
    const page = bell({
      api: (api) =>
        api.get("/api/notifications", ({ query }) => {
          const before = Number(query.get("beforeId") ?? 1000);
          return query.get("history") === "true" && query.get("unread") === "false"
            ? all.filter((row) => row.id < before).slice(0, 31)
            : [];
        }),
    });
    await openTab(page);
    expect(await screen.findByText("All caught up — no unread notifications")).toBeInTheDocument();

    await page.user.click(screen.getByRole("button", { name: "History" }));
    expect(await screen.findByText("Notice 100")).toBeInTheDocument();
    expect(screen.queryByText("Notice 70")).not.toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Older" }));
    expect(await screen.findByText("Notice 70")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Older" })).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Newer" }));
    expect(await screen.findByText("Notice 100")).toBeInTheDocument();

    await page.user.click(screen.getByRole("tab", { name: "Factory" }));
    await waitFor(() =>
      expect(page.api.callsTo("GET", "/api/notifications").some((call) => call.query.get("type") === "factory")).toBe(
        true
      )
    );
  });

  it("offers a retry when the list cannot be loaded", async () => {
    let broken = true;
    const page = bell({
      api: (api) =>
        api.get("/api/notifications", () => (broken ? respond(500, { message: "down" }) : [notice({ id: 3 })])),
    });
    await openTab(page);
    expect(await screen.findByText("Unable to load notifications")).toBeInTheDocument();
    broken = false;
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Notice 3")).toBeInTheDocument();
  });
});

describe("Payment requests from another company", () => {
  it("approves into the chosen account, never the linked one", async () => {
    const page = bell({
      api: (api) => api.post("/api/intercompany-requests/5/approve", { success: true, voucherNumber: "RV-77" }),
    });
    await openTab(page, /^Intercompany/);
    await page.user.click(within(await screen.findByTestId("ic-request-5")).getByRole("button", { name: "Approve" }));

    const dialog = await screen.findByRole("dialog", { name: "Approve Payment Request" });
    expect(dialog).toHaveTextContent("From: North Branch");
    expect(within(dialog).getByRole("button", { name: "Approve & Post" })).toBeDisabled();
    await page.user.click(within(dialog).getByRole("combobox"));
    await screen.findByRole("option", { name: "Main bank" });
    expect(screen.queryByRole("option", { name: "Due to North Branch" })).not.toBeInTheDocument();
    await page.user.click(screen.getByRole("option", { name: "Main bank" }));
    await page.user.click(within(dialog).getByRole("button", { name: "Approve & Post" }));

    expect(await screen.findByText("Mirror voucher RV-77 created.")).toBeInTheDocument();
    expect(page.writes()).toEqual([
      { method: "POST", path: "/api/intercompany-requests/5/approve", body: { destLedgerAccountId: 71 } },
    ]);
    expect(screen.queryByRole("dialog", { name: "Approve Payment Request" })).not.toBeInTheDocument();
  });

  it("keeps the approval open when the server refuses, and sends nothing on cancel", async () => {
    const page = bell({
      api: (api) => api.post("/api/intercompany-requests/5/approve", respond(400, { message: "The period is closed" })),
    });
    await openTab(page, /^Intercompany/);
    await page.user.click(within(await screen.findByTestId("ic-request-5")).getByRole("button", { name: "Approve" }));
    const dialog = await screen.findByRole("dialog", { name: "Approve Payment Request" });
    await page.user.click(within(dialog).getByRole("combobox"));
    await page.user.click(await screen.findByRole("option", { name: "Main bank" }));
    await page.user.click(within(dialog).getByRole("button", { name: "Approve & Post" }));
    expect(await screen.findByText("Approval failed")).toBeInTheDocument();
    expect(screen.getByText(/The period is closed/)).toBeInTheDocument();
    expect(page.writes()).toHaveLength(1);

    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    expect(page.writes()).toHaveLength(1);
  });

  it("dismisses one with a note", async () => {
    let refuse = true;
    const page = bell({
      api: (api) =>
        api.post("/api/intercompany-requests/6/dismiss", () =>
          refuse ? respond(409, { message: "Already approved" }) : { success: true }
        ),
    });
    await openTab(page, /^Intercompany/);
    await page.user.click(within(await screen.findByTestId("ic-request-6")).getByRole("button", { name: "Dismiss" }));
    const dialog = await screen.findByRole("dialog", { name: "Dismiss Request" });
    await page.user.type(within(dialog).getByLabelText("Note (optional)"), "Paid in cash");
    await page.user.click(within(dialog).getByRole("button", { name: "Dismiss" }));
    expect(await screen.findByText("Dismiss failed")).toBeInTheDocument();
    expect(dialog).toBeInTheDocument();

    refuse = false;
    await page.user.click(within(dialog).getByRole("button", { name: "Dismiss" }));
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    expect(page.sent("POST", "/api/intercompany-requests/6/dismiss")).toEqual([
      { note: "Paid in cash" },
      { note: "Paid in cash" },
    ]);
  });

  it("dismisses all only after confirmation and says when some could not be dismissed", async () => {
    const page = bell({
      api: (api) => {
        api.post("/api/intercompany-requests/5/dismiss", { success: true });
        api.post("/api/intercompany-requests/6/dismiss", respond(409, { message: "Already approved" }));
      },
    });
    await openTab(page, /^Intercompany/);
    const dismissAll = await screen.findByRole("button", { name: "Dismiss all" });
    await waitFor(() => expect(dismissAll).toBeEnabled());
    await page.user.click(dismissAll);
    const first = await screen.findByRole("dialog", { name: "Dismiss all intercompany requests?" });
    expect(first).toHaveTextContent("Dismiss all 2 pending intercompany payment requests shown to you?");
    await page.user.click(within(first).getByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);

    await page.user.click(screen.getByTestId("button-notifications-bell"));
    await page.user.click(await screen.findByTestId("button-ic-dismiss-all"));
    await page.user.click(await screen.findByRole("button", { name: "Dismiss all (2)" }));
    expect(await screen.findByText("Some requests could not be dismissed")).toBeInTheDocument();
    expect(screen.getByText(/1 dismissed; 1 could not be dismissed/)).toBeInTheDocument();
    expect(page.sent("POST", "/api/intercompany-requests/5/dismiss")).toEqual([
      { note: "Bulk dismissed from notification center" },
    ]);
  });

  it("opens the full list, and says when nothing is pending", async () => {
    const page = bell({ api: (api) => api.get("/api/intercompany-requests", []) });
    await openTab(page, /^Intercompany/);
    expect(await screen.findByText("No pending requests")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "View all" }));
    expect(page.path()).toBe("/intercompany-requests");
  });
});

/** Tickets as the server lists and reports them (server/routes/ticket). */
import { screen } from "@testing-library/react";
import TicketManagement from "@/pages/ticket-management/TicketManagement";
import type { Detail, Conversation } from "@/pages/tickets/TicketConversationApi";
import type { Report } from "@/pages/tickets/TicketAdminDashboardHelpers";
import type { Ticket } from "@/pages/ticket-management/useTicketFormState";
import type { FakeApi } from "../fakeApi";
import { renderPage } from "../pageHarness";

export const ticket = (over: Partial<Ticket> = {}): Ticket => ({
  id: 7,
  ticketNumber: "TK-0007",
  title: "Wrong amount",
  category: "Voucher Error",
  priority: "high",
  status: "open",
  sourceMode: "erp",
  assignedTo: "u1",
  createdBy: "u2",
  createdAt: "2026-03-01T10:00:00.000Z",
  dueAt: "2026-03-02T10:00:00.000Z",
  description: "PV-3 should be 125",
  ...over,
});

const nothingAllowed = { seen: false, start: false, finalize: false, reopen: false };

export const detail = (
  over: Partial<Ticket> = {},
  capabilities: Partial<Detail["capabilities"]> = {},
  records: Detail["records"] = []
): Detail => ({ ticket: ticket(over), records, capabilities: { ...nothingAllowed, ...capabilities } });

export const conversation: Conversation = {
  comments: [{ id: 1, authorId: "u2", body: "Please check", createdAt: "2026-03-01T11:00:00.000Z" }],
  attachments: [
    {
      id: 1,
      fileName: "receipt.png",
      mimeType: "image/png",
      sizeBytes: 2048,
      createdAt: "2026-03-01T11:00:00.000Z",
      uploadedBy: "u2",
    },
    {
      id: 2,
      fileName: "note.pdf",
      mimeType: "application/pdf",
      sizeBytes: 1024,
      createdAt: "2026-03-01T11:00:00.000Z",
      uploadedBy: "gone",
    },
  ],
  events: [
    { id: 1, actorId: "u2", eventType: "ticket_created", reason: null, createdAt: "2026-03-01T10:00:00.000Z" },
    { id: 2, actorId: "u1", eventType: "reopened", reason: "Still wrong", createdAt: "2026-03-01T12:00:00.000Z" },
  ],
};

export const report: Report = {
  summary: {
    total: "10",
    open: "3",
    seen: "1",
    working: "2",
    reopened: "0",
    finalized: "4",
    overdue: "1",
    urgent: "1",
    avg_resolution_hours: "5.25",
    resolved_within_24_hours: "3",
  },
  byStatus: [{ label: "open", count: "3", overdue: "1" }],
  byCategory: [{ label: "Voucher Error", count: "6", overdue: "1" }],
  byEmployee: [
    { user_id: "u1", username: "amina", count: "6", finalized: "4", overdue: "1", avg_resolution_hours: "5.3" },
    { user_id: "u9", username: null, count: "1", finalized: "0", overdue: "0", avg_resolution_hours: null },
  ],
  byCreatedDay: [{ day: "2026-03-01", created: "4", finalized: "2" }],
  overdueCases: [
    {
      id: 7,
      ticket_number: "TK-0007",
      title: "Wrong amount",
      assigned_to: "u1",
      username: "amina",
      status: "open",
      priority: "high",
      due_at: "2026-03-02T10:00:00.000Z",
      overdue_hours: "12.0",
    },
  ],
  generatedAt: "2026-03-03T10:00:00.000Z",
};

/** The ticket desk; `at` is the address it is opened with, which it reads from the browser itself. */
export async function openTickets(setup?: (api: FakeApi) => void, at = "/tickets", factory = false) {
  window.history.replaceState(null, "", at);
  const page = renderPage(<TicketManagement sourceMode={factory ? "factory" : "erp"} />, {
    route: at,
    api: (api) => {
      api.get("/api/tickets/users", {
        users: [
          { id: "u1", username: "amina" },
          { id: "u2", username: "karim" },
        ],
      });
      api.get("/api/tickets/dashboard-access", { canViewDashboard: true, canExport: true });
      api.get("/api/tickets/dashboard", report);
      api.get("/api/tickets", { tickets: [ticket()], page: 1, hasMore: true });
      api.get("/api/tickets/7", detail());
      api.get("/api/tickets/7/conversation", conversation);
      setup?.(api);
    },
  });
  await screen.findByRole("main");
  return page;
}

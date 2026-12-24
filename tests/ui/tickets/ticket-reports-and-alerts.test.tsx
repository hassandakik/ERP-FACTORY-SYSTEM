/** The company-wide ticket report, and how a person is told about tickets. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { captureDownloads } from "../downloads";
import { choose } from "../pageControls";
import { respond } from "../pageHarness";
import { openTickets, report } from "./ticketData";

describe("the ticket report", () => {
  it("shows the figures and opens an overdue case", async () => {
    const page = await openTickets(undefined, "/factory/tickets", true);
    await page.user.click(await screen.findByRole("button", { name: "Admin Dashboard" }));
    expect(await screen.findByText("5.3 hours")).toBeInTheDocument();
    expect(screen.getByText("6 · 1 overdue")).toBeInTheDocument();
    expect(screen.getByRole("row", { name: /^u9/ })).toHaveTextContent("u9100—");
    expect(screen.getByRole("row", { name: /^2026-03-01/ })).toHaveTextContent("2026-03-0142");
    await page.user.click(within(screen.getByRole("row", { name: /^TK-0007/ })).getByRole("button", { name: "View" }));
    expect(await screen.findByRole("heading", { name: "Wrong amount" })).toBeInTheDocument();
    expect(page.path()).toContain("/factory/tickets");
  });

  it("asks for what the filters say only once they are applied, and exports the same", async () => {
    const downloads = captureDownloads();
    const page = await openTickets((api) => api.get("/api/tickets/export", "number\nTK-0007"), "/tickets?dashboard=1");
    await screen.findByText("5.3 hours");
    fireEvent.change(screen.getByLabelText("Created from (UTC)"), { target: { value: "2026-03-01" } });
    fireEvent.change(screen.getByLabelText("Created through (UTC)"), { target: { value: "2026-03-31" } });
    await choose(page, screen.getByRole("combobox", { name: "Status" }), "open");
    await choose(page, screen.getByRole("combobox", { name: "Priority" }), "high");
    await choose(page, screen.getByRole("combobox", { name: "Source" }), "Factory");
    await choose(page, screen.getByRole("combobox", { name: "Assigned employee" }), "amina");
    await page.user.type(screen.getByRole("textbox", { name: "Issue category" }), " Other ");
    const asked = () => page.api.callsTo("GET", "/api/tickets/dashboard").map(({ query }) => query.toString());
    expect(asked()).toEqual([""]);
    await page.user.click(screen.getByRole("button", { name: "Apply filters" }));
    const filtered =
      "from=2026-03-01&to=2026-03-31&status=open&priority=high&sourceMode=factory&category=Other&assignedTo=u1";
    await waitFor(() => expect(asked()).toEqual(["", filtered]));
    const exportButton = screen.getByRole("button", { name: /Export/ });
    await waitFor(() => expect(exportButton).toBeEnabled());
    await page.user.click(exportButton);
    await waitFor(() => expect(downloads.names()).toEqual([expect.stringMatching(/ticket.report.*\.csv$/i)]));
    expect(page.api.callsTo("GET", "/api/tickets/export")[0].query.toString()).toBe(filtered);
    page.api.get("/api/tickets/export", respond(403, { message: "Export is not allowed" }));
    await page.user.click(exportButton);
    expect(await screen.findByRole("alert")).toHaveTextContent("Export is not allowed");
    await page.user.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByLabelText("Created from (UTC)")).toHaveValue("");
    downloads.restore();
  });

  it("copes with nothing to report and with no access", async () => {
    const page = await openTickets(
      (api) =>
        api.get("/api/tickets/dashboard", {
          ...report,
          summary: { ...report.summary, avg_resolution_hours: null },
          overdueCases: [],
          byEmployee: [],
        }),
      "/tickets?dashboard=1"
    );
    expect(await screen.findByText("No overdue tickets match your filters.")).toBeInTheDocument();
    expect(screen.getByText("No employee results for these filters.")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Back to tickets" }));
    expect(await screen.findByRole("button", { name: /TK-0007/ })).toBeInTheDocument();
    page.unmount();
    await openTickets((api) => api.get("/api/tickets/dashboard", respond(403)), "/tickets?dashboard=1");
    expect(await screen.findByRole("alert", {}, { timeout: 8000 })).toHaveTextContent(
      "You do not have permission to view company-wide ticket reports."
    );
  }, 15000);
});

describe("ticket alerts", () => {
  const saved = { email: "", whatsappNumber: "+100", emailEnabled: false, whatsappEnabled: true };

  it("saves where alerts go", async () => {
    const page = await openTickets((api) => {
      api.get("/api/tickets/notification-settings", saved);
      api.put("/api/tickets/notification-settings", respond(400, { message: "Phone number is not valid" }));
    });
    await page.user.click(screen.getByRole("button", { name: "Notification settings" }));
    await page.user.type(await screen.findByRole("textbox", { name: "Email address" }), "a@example.com");
    await page.user.click(screen.getByRole("checkbox", { name: /Send ticket alerts/ }));
    await page.user.click(screen.getByRole("checkbox", { name: /I consent/ }));
    await page.user.type(screen.getByRole("textbox", { name: /WhatsApp phone number/ }), "2");
    await page.user.click(screen.getByRole("button", { name: "Save notification preferences" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Phone number is not valid");
    page.api.put("/api/tickets/notification-settings", { saved: true });
    await page.user.click(screen.getByRole("button", { name: "Save notification preferences" }));
    expect(await screen.findByRole("button", { name: "+ Create Ticket" })).toBeInTheDocument();
    expect(page.sent("PUT", "/api/tickets/notification-settings").at(-1)).toEqual({
      email: "a@example.com",
      whatsappNumber: "+1002",
      emailEnabled: true,
      whatsappEnabled: false,
    });
  });

  it("says when the settings cannot be read, and closes", async () => {
    const page = await openTickets((api) => api.get("/api/tickets/notification-settings", respond(403)));
    await page.user.click(screen.getByRole("button", { name: "Notification settings" }));
    expect(await screen.findByRole("alert", {}, { timeout: 8000 })).toHaveTextContent("Could not load settings.");
    await page.user.click(screen.getByRole("button", { name: "Close" }));
    expect(await screen.findByRole("button", { name: "+ Create Ticket" })).toBeInTheDocument();
  }, 15000);
});

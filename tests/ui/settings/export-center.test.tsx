/** Export Center: starting an export, following it to the end, and the delivery settings beneath it. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { ExportCenter } from "@/pages/settings/ExportCenter";
import { ExportProgressDialog } from "@/pages/settings/ExportProgressDialog";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

afterEach(() => vi.restoreAllMocks());

const run = {
  id: 1,
  runType: "manual_download",
  status: "success",
  startedAt: "2026-05-01T08:00:00Z",
  zipSizeBytes: 2048,
  companiesCount: 2,
  companyFilesCount: 4,
};
const readiness = {
  emailScheduleEnabled: true,
  gmailConfigured: true,
  emailRecipientCount: 1,
  whatsappEnabled: true,
  whatsappDailyAutoSend: true,
  whatsappDailyRecipientId: 9,
  whatsappDailyRecipientActive: true,
  companiesCount: 2,
};
const START = "/api/export/start";

function open(options: RenderPageOptions = {}) {
  return renderPage(<ExportCenter />, {
    role: "Owner",
    ...options,
    api: (api) => {
      api.get("/api/export/settings", {
        gmailUser: "x@example.com",
        scheduleEnabled: true,
        lastRunAt: null,
        scheduleHour: 18,
        scheduleTimezone: "UTC",
      });
      api.get("/api/export/recipients", [
        { id: 1, email: "books@example.com", active: true, created_at: "2026-01-01T00:00:00Z" },
      ]);
      api.get("/api/export/companies", [
        { id: 4, name: "GC", code: "GC" },
        { id: 5, name: "Kolwezi", code: "KZ" },
      ]);
      api.get("/api/export/backup-status", {
        latestRun: run,
        recentRuns: [
          run,
          { ...run, id: 2, status: "partial_failed" },
          { ...run, id: 3, status: "failed", runType: "scheduled" },
        ],
        readiness,
        issues: [],
      });
      api.get("/api/whatsapp/settings", { enabled: true, dailyRecipientId: 9, hasCredentials: true });
      api.get("/api/whatsapp/recipients", [
        { id: 9, chatId: "a@g.us", name: "Directors", isGroup: true, active: true },
        { id: 10, chatId: "b@c.us", name: "Accountant", isGroup: false, active: false },
      ]);
      api.get("/api/whatsapp/np-settings", { recipientId: null, enabled: false, autoSend: false });
      options.api?.(api);
    },
  });
}
type Page = ReturnType<typeof open>;

describe("daily export", () => {
  it("exports the chosen dates by email and follows the job to the end", async () => {
    let status = "running";
    const page = open({
      api: (api) => {
        api.post(START, { jobId: "j1" });
        api.get("/api/export/job/j1", () => ({
          status,
          hasZip: true,
          steps: [
            { time: "08:00", message: "Reading GC", type: "info" },
            { time: "08:01", message: "Kolwezi has no sales", type: "warning" },
          ],
        }));
      },
    });
    fireEvent.change(await screen.findByTestId("input-daily-from"), { target: { value: "2026-04-01" } });
    fireEvent.change(screen.getByTestId("input-daily-to"), { target: { value: "2026-04-30" } });
    expect(screen.getByText("Selected range: 2026-04-01 to 2026-04-30")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("menu-export-email")).toBeEnabled());
    await page.user.click(screen.getByTestId("menu-export-email"));
    expect(await screen.findByText("Kolwezi has no sales")).toBeInTheDocument();
    expect(screen.getByTestId("button-close-progress")).toBeDisabled();
    status = "done";
    expect(await screen.findByText("Export emailed successfully to all recipients.")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-close-progress"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(page.sent("POST", START)).toEqual([{ mode: "email", fromDate: "2026-04-01", toDate: "2026-04-30" }]);
    await page.user.click(screen.getByText("Clear dates and use full history"));
    expect(screen.getByText("Full history selected")).toBeInTheDocument();
  });

  it("sends the full history to WhatsApp and reports a refused export", async () => {
    const page = open({
      api: (api) => {
        api.post(START, respond(409, { message: "An export is already running" }));
        api.post("/api/daily-export/trigger-whatsapp", { message: "Sending to Directors" });
      },
    });
    await waitFor(() => expect(screen.getByTestId("menu-export-whatsapp")).toBeEnabled());
    await page.user.click(screen.getByTestId("menu-export-whatsapp"));
    expect(await screen.findByText("Sending to Directors")).toBeInTheDocument();
    expect(page.sent("POST", "/api/daily-export/trigger-whatsapp")).toEqual([{}]);
    await page.user.click(screen.getByTestId("button-export-now"));
    expect(await screen.findByText(/already running/)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("filters the run history and lists the companies included", async () => {
    const page = open();
    expect(await screen.findByText("3 of 3 recent runs")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("filter-history-failed"));
    expect(screen.getByText("2 of 3 recent runs")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("filter-history-success"));
    expect(screen.getByText("1 of 3 recent runs")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("filter-history-running"));
    expect(screen.getByText("No runs match this filter.")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-toggle-history"));
    expect(screen.queryByTestId("filter-history-all")).toBeNull();
    await page.user.click(screen.getByTestId("button-toggle-companies"));
    expect(screen.getByText("Kolwezi")).toBeInTheDocument();
  });

  it("asks for nothing else until export settings can be read", async () => {
    let refuse = true;
    const page = open({
      api: (api) =>
        api.get("/api/export/settings", () =>
          refuse ? respond(403, { message: "Owners only" }) : { gmailUser: "", scheduleEnabled: false }
        ),
    });
    expect(await screen.findByText(/Owners only/)).toBeInTheDocument();
    expect(page.api.callsTo("GET", "/api/export/recipients")).toEqual([]);
    refuse = false;
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("button-export-now")).toBeInTheDocument();
  });
});

describe("recipients and sender", () => {
  const RECIPIENTS = "/api/export/recipients";

  it("adds and removes an email recipient", async () => {
    const page = open({
      confirmHost: true,
      api: (api) => {
        api.post(RECIPIENTS, {});
        api.delete(`${RECIPIENTS}/1`, {});
      },
    });
    const input = await screen.findByTestId("input-new-recipient");
    await page.user.type(input, "new@example.com{Enter}");
    expect(await screen.findByText("Recipient added")).toBeInTheDocument();
    expect(input).toHaveValue("");
    expect(page.sent("POST", RECIPIENTS)).toEqual([{ email: "new@example.com" }]);
    await page.user.click(screen.getByTestId("button-remove-recipient-1"));
    const dialog = within(await screen.findByRole("alertdialog"));
    await page.user.click(dialog.getByRole("button", { name: /remove|delete|confirm/i }));
    expect(await screen.findByText("Recipient removed")).toBeInTheDocument();
    expect(page.api.callsTo("DELETE", `${RECIPIENTS}/1`)).toHaveLength(1);
  });

  it("says why an address was refused, and shows who gets WhatsApp reports", async () => {
    const page = open({ api: (api) => api.post(RECIPIENTS, respond(400, { message: "Already a recipient" })) });
    await page.user.type(await screen.findByTestId("input-new-recipient"), "books@example.com");
    await page.user.click(screen.getByTestId("button-add-recipient"));
    expect(await screen.findByText(/Already a recipient/)).toBeInTheDocument();
    expect(await screen.findByTestId("row-wa-recipient-9")).toHaveTextContent("DirectorsGroup");
    expect(screen.getByText("Not configured")).toBeInTheDocument();
  });

  async function openAdvanced(page: Page) {
    await page.user.click(await screen.findByRole("button", { name: "Show Advanced Settings" }));
    return screen.findByTestId("input-gmail-user");
  }

  it("changes only the sender details that were typed", async () => {
    const answers = [respond(400, { message: "Bad app password" }), {}];
    const page = open({ api: (api) => api.put("/api/export/settings", () => answers.shift()) });
    const user = await openAdvanced(page);
    await page.user.type(screen.getByTestId("input-gmail-password"), "abcd");
    await page.user.click(screen.getByRole("button", { name: "Show password" }));
    expect(screen.getByTestId("input-gmail-password")).toHaveAttribute("type", "text");
    await page.user.click(screen.getByTestId("button-save-gmail"));
    expect(await screen.findByText(/Bad app password/)).toBeInTheDocument();
    expect(screen.getByTestId("input-gmail-password")).toHaveValue("abcd");
    await page.user.type(user, "me@example.com");
    await page.user.click(screen.getByTestId("button-save-gmail"));
    expect(await screen.findByText("Settings saved")).toBeInTheDocument();
    expect(page.sent("PUT", "/api/export/settings")).toEqual([
      { scheduleEnabled: true, gmailAppPassword: "abcd" },
      { scheduleEnabled: true, gmailUser: "me@example.com", gmailAppPassword: "abcd" },
    ]);
    expect(user).toHaveValue("");
  });
});

describe("export progress", () => {
  it("downloads the finished file once", async () => {
    const downloads: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.getAttribute("href") ?? "");
    });
    renderPage(<ExportProgressDialog jobId="j2" mode="download" open onClose={() => undefined} />, {
      api: (api) =>
        api.get("/api/export/job/j2", {
          status: "done",
          hasZip: true,
          steps: [{ time: "1", message: "Zipped", type: "success" }],
        }),
    });
    expect(await screen.findByText(/your ZIP file is downloading now/)).toBeInTheDocument();
    // The download starts just after the message is on screen.
    await waitFor(() => expect(downloads).toEqual(["/api/export/download/j2"]));
  });

  it("shows why an export failed", async () => {
    renderPage(<ExportProgressDialog jobId="j3" mode="download" open onClose={() => undefined} />, {
      api: (api) =>
        api.get("/api/export/job/j3", {
          status: "error",
          hasZip: false,
          error: "Disk is full",
          steps: [{ time: "1", message: "Stopped", type: "error" }],
        }),
    });
    expect(await screen.findByText("Disk is full")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Export Failed" })).toBeInTheDocument();
  });

  it("can be closed when the server no longer knows the job, and survives a dropped request", async () => {
    const onClose = vi.fn();
    const answers = [respond(503, { message: "Restarting" }), respond(404, { message: "Job not found" })];
    const page = renderPage(<ExportProgressDialog jobId="j4" mode="email" open onClose={onClose} />, {
      api: (api) => api.get("/api/export/job/j4", () => answers.shift() ?? respond(404, { message: "Job not found" })),
    });
    expect(screen.getByTestId("button-close-progress")).toBeDisabled();
    expect(await screen.findByRole("heading", { name: "Export Failed" })).toBeInTheDocument();
    expect(screen.getByText(/Job not found/)).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-close-progress"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

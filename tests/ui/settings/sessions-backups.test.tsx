/** Who is signed in, who signed in before, and whether the last backup was sent. */
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { BackupRun, BackupStatus } from "@/pages/settings/ExportCenterTypes";
import { ActiveSessionsTab } from "@/pages/settings/ActiveSessionsTab";
import { BackupStatusCard } from "@/pages/settings/BackupStatusCard";
import { LoginHistoryTab } from "@/pages/settings/LoginHistoryTab";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0 Safari/537.36";
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1 Version/19.0 Mobile Safari/604.1";

describe("Active sessions", () => {
  const URL = "/api/sessions";
  const session = (sid: string, extra: object = {}) => ({
    sid,
    isCurrent: false,
    userId: "u1",
    username: "maya",
    role: "Admin",
    expires: "2099-01-01T00:00:00Z",
    userAgent: WINDOWS,
    ip: "10.0.0.8",
    loginAt: "2026-12-20T08:00:00Z",
    city: "Beirut",
    country: "Lebanon",
    ...extra,
  });
  const open = (isAdmin: boolean, sessions: object[], extra?: RenderPageOptions["api"]) =>
    renderPage(<ActiveSessionsTab isAdmin={isAdmin} />, {
      api: (api) => {
        api.get(URL, sessions);
        extra?.(api);
      },
    });

  it.each([
    [WINDOWS, "Chrome on Windows"],
    [`${WINDOWS} Edg/143.0`, "Edge on Windows"],
    [`${WINDOWS} OPR/110.0`, "Opera on Windows"],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0) AppleWebKit/605.1 Version/19.0 Safari/605.1", "Safari on macOS"],
    [IPHONE, "Safari on iOS"],
    ["Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0", "Firefox on Linux"],
    ["Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 Chrome/143.0 Mobile Safari/537.36", "Chrome on Android"],
    ["curl/8.9", "curl/8.9"],
    [null, "Unknown browser"],
  ])("names the device for %s", async (userAgent, label) => {
    open(false, [session("aaaaaaaa1", { userAgent })]);
    expect(await screen.findByText(label)).toBeInTheDocument();
  });

  it("groups everyone's sessions by user for an admin and never offers to revoke this device", async () => {
    const page = open(
      true,
      [
        session("current01", { isCurrent: true }),
        session("other0001", { username: "omar", userId: "u2", city: null, country: null }),
        session("nameless1", { username: "", userId: "" }),
      ],
      (api) => api.delete(new RegExp(`^${URL}/other0001$`), {})
    );
    expect(await screen.findByText("omar")).toBeInTheDocument();
    expect(screen.getByText("unknown")).toBeInTheDocument();
    expect(screen.getByTestId("badge-current-session")).toBeInTheDocument();
    expect(screen.queryByTestId("button-revoke-current0")).not.toBeInTheDocument();
    expect(screen.queryByTestId("button-signout-all")).not.toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-revoke-other000"));
    expect(await screen.findByText("Session revoked")).toBeInTheDocument();
    expect(page.writes().map((call) => `${call.method} ${call.path}`)).toEqual([`DELETE ${URL}/other0001`]);
  });

  it("signs a user out of all other devices, and says why when it cannot", async () => {
    let refuse = true;
    const page = open(false, [session("current01", { isCurrent: true }), session("other0001")], (api) => {
      const reply = () => (refuse ? respond(400, { message: "Try later" }) : {});
      api.delete(URL, reply);
      api.delete(`${URL}/*`, reply);
    });
    await page.user.click(await screen.findByTestId("button-signout-all"));
    expect(await screen.findByText("Failed to sign out sessions")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-revoke-other000"));
    expect(await screen.findByText("Failed to revoke session")).toBeInTheDocument();
    refuse = false;
    await page.user.click(screen.getByTestId("button-signout-all"));
    expect(await screen.findByText("All other sessions signed out")).toBeInTheDocument();
  });

  it("retries a failed load and says when there are none", async () => {
    let failing = true;
    const page = open(false, [], (api) => api.get(URL, () => (failing ? respond(500, { message: "down" }) : [])));
    const retry = await screen.findByRole("button", { name: "Try again" });
    failing = false;
    await page.user.click(retry);
    expect(await screen.findByText("No active sessions found.")).toBeInTheDocument();
  });
});

describe("Login history", () => {
  const URL = "/api/login-history";
  const entry = {
    id: 1,
    username: "Maya",
    companyName: "Test Co",
    loginAt: "2026-12-20T08:00:00Z",
    ipAddress: "10.0.0.8",
    city: "Beirut",
    country: "Lebanon",
    userAgent: IPHONE,
  };
  const bare = { ...entry, id: 2, username: "Omar", companyName: null, ipAddress: null, city: null, country: null };

  it("shows place and device, marks what is unknown and filters by name", async () => {
    const page = renderPage(<LoginHistoryTab />, {
      api: (api) => api.get(URL, [entry, { ...bare, userAgent: null }]),
    });
    expect(await screen.findByTestId("text-login-location-1")).toHaveTextContent("Beirut, Lebanon");
    expect(screen.getByTestId("text-login-device-1")).toHaveTextContent("Mobile");
    const unknown = within(screen.getByTestId("row-login-2"));
    expect(unknown.getAllByText("Unknown")).toHaveLength(2);
    expect(unknown.getAllByText("-")).toHaveLength(2);
    await page.user.type(screen.getByTestId("input-filter-username"), "may");
    expect(screen.queryByTestId("row-login-2")).not.toBeInTheDocument();
    await page.user.type(screen.getByTestId("input-filter-username"), "zz");
    expect(screen.getByText("No login history found.")).toBeInTheDocument();
  });

  it("retries a failed load", async () => {
    let failing = true;
    const page = renderPage(<LoginHistoryTab />, {
      api: (api) => api.get(URL, () => (failing ? respond(500, { message: "down" }) : [entry])),
    });
    const retry = await screen.findByRole("button", { name: "Try again" });
    failing = false;
    await page.user.click(retry);
    expect(await screen.findByTestId("row-login-1")).toBeInTheDocument();
  });
});

describe("Backup status", () => {
  const run = (extra: Partial<BackupRun> = {}): BackupRun => ({
    id: 9,
    runType: "daily",
    status: "success",
    startedAt: "2026-12-20T08:00:00Z",
    ...extra,
  });
  const status = (runs: BackupRun[], issues: string[] = []): BackupStatus => ({
    latestRun: runs[0] ?? null,
    recentRuns: runs,
    issues,
    readiness: {
      emailScheduleEnabled: true,
      gmailConfigured: true,
      emailRecipientCount: 1,
      whatsappEnabled: true,
      whatsappDailyAutoSend: false,
      whatsappDailyRecipientId: null,
      whatsappDailyRecipientActive: false,
      companiesCount: 1,
    },
  });
  const open = (value: BackupStatus, api?: RenderPageOptions["api"]) => {
    const onRefresh = vi.fn();
    const page = renderPage(<BackupStatusCard status={value} onRefresh={onRefresh} isRefreshing={false} />, { api });
    return { page, onRefresh };
  };

  it("says when nothing has run and lists what blocks automatic sending", async () => {
    const { page, onRefresh } = open(status([], ["No recipients", "Gmail is not set up"]));
    expect(screen.getByText("No exports have run yet")).toBeInTheDocument();
    expect(screen.getByText(/2 issues/)).toBeInTheDocument();
    expect(screen.getByText("Gmail is not set up")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-refresh-backup-status"));
    expect(onRefresh).toHaveBeenCalledOnce();
  });

  it("shows a delivered backup without a retry", () => {
    open(status([run({ zipSizeBytes: 2048, companiesCount: 3, emailAttempted: true, emailSuccess: true })], ["One"]));
    expect(screen.getByText("Success")).toBeInTheDocument();
    expect(screen.getByText(/1 issue/)).toBeInTheDocument();
    expect(screen.getByText("Email: Sent")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });

  it("retries each failed delivery separately and reports a refused retry", async () => {
    const failed = run({
      status: "partial_failed",
      emailAttempted: true,
      emailError: "Mailbox full",
      whatsappAttempted: true,
      whatsappError: "Instance asleep",
      skippedReason: "One company skipped",
    });
    const { page } = open(status([failed]), (api) => {
      api.post("/api/export/retry-email/9", {});
      api.post("/api/export/retry-whatsapp/9", respond(400, { message: "Still asleep" }));
    });
    for (const reason of ["Email: Mailbox full", "WhatsApp: Instance asleep", "Note: One company skipped"]) {
      expect(screen.getByText(reason)).toBeInTheDocument();
    }
    const [email, whatsapp] = screen.getAllByRole("button", { name: "Try again" });
    await page.user.click(email);
    expect(await screen.findByText("Retry requested")).toBeInTheDocument();
    await page.user.click(whatsapp);
    expect(await screen.findByText("Retry failed")).toBeInTheDocument();
    expect(page.writes().map((call) => call.path)).toEqual([
      "/api/export/retry-email/9",
      "/api/export/retry-whatsapp/9",
    ]);
  });

  it("reports the opposite results: a refused email retry and an accepted WhatsApp retry", async () => {
    const failed = run({ status: "failed", emailAttempted: true, whatsappAttempted: true });
    const { page } = open(status([failed]), (api) => {
      api.post("/api/export/retry-email/9", respond(400, { message: "No sender" }));
      api.post("/api/export/retry-whatsapp/9", {});
    });
    const [email, whatsapp] = screen.getAllByRole("button", { name: "Try again" });
    await page.user.click(email);
    expect(await screen.findByText("Retry failed")).toBeInTheDocument();
    await page.user.click(whatsapp);
    expect(await screen.findByText("Retry requested")).toBeInTheDocument();
  });

  it("treats a run as stalled only after five minutes and dismisses it", async () => {
    let reply: object = { cleared: 1 };
    const stalled = run({ status: "running", startedAt: new Date(Date.now() - 6 * 60_000).toISOString() });
    const { page, onRefresh } = open(status([stalled]), (api) =>
      api.post("/api/export/cleanup-stuck-runs", () => reply)
    );
    expect(screen.getByText("1 stalled run need attention")).toBeInTheDocument();
    const dismiss = screen.getByTestId("button-dismiss-stuck-runs");
    await page.user.click(dismiss);
    expect(await screen.findByText("Dismissed 1 stalled run")).toBeInTheDocument();
    expect(onRefresh).toHaveBeenCalledOnce();
    reply = { cleared: 0 };
    await waitFor(() => expect(dismiss).toBeEnabled());
    await page.user.click(dismiss);
    expect(await screen.findByText("No stalled runs found")).toBeInTheDocument();
    reply = respond(500, { message: "Database offline" });
    await waitFor(() => expect(dismiss).toBeEnabled());
    await page.user.click(dismiss);
    expect(await screen.findByText("Dismiss failed")).toBeInTheDocument();
  });

  it("leaves a run that has just started alone", () => {
    open(status([run({ status: "running", startedAt: new Date().toISOString(), emailAttempted: true })]));
    expect(screen.getByText("A backup is currently in progress")).toBeInTheDocument();
    expect(screen.queryByTestId("button-dismiss-stuck-runs")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });
});

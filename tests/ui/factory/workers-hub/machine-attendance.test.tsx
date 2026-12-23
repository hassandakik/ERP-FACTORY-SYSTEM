/** Attendance page, live terminal days: filters, scans behind a day, exports, shift forms and approving. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { MachineAttendanceReport, MachineAttendanceRow } from "@shared/factoryMachineAttendanceContract";
import { FactoryMachineAttendanceCard } from "@/pages/factory/factoryattendance/machine/FactoryMachineAttendanceCard";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../../pageHarness";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import { captureDownloads, capturePrints, workbookRows } from "../downloads";

const PATH = "/api/factory/settings/machine-attendance";
const DATE = "2026-06-15";
const calculation = (changes: Partial<MachineAttendanceRow["calculation"]> = {}) => ({
  status: "Present" as const,
  clockIn: `${DATE}T05:00:00.000Z`,
  clockOut: `${DATE}T14:00:00.000Z`,
  workedMinutes: 540,
  regularMinutes: 480,
  overtimeMinutes: 60,
  lateMinutes: 0,
  earlyMinutes: 0,
  breakMinutes: 30,
  shiftStartAt: null,
  shiftEndAt: null,
  complete: true,
  issues: [],
  scans: [],
  ...changes,
});
const row = (id: number, changes: Partial<MachineAttendanceRow> = {}): MachineAttendanceRow => ({
  id,
  date: DATE,
  kind: "worker",
  personId: id,
  name: `Worker ${id}`,
  code: `C${id}`,
  locationId: 1,
  location: "Main",
  shiftName: "Day",
  dayKind: "work",
  timezone: "Asia/Beirut",
  calculation: calculation(),
  officialStatus: null,
  approval: null,
  changedAfterApproval: false,
  fingerprint: String(id % 10).repeat(64),
  canApprove: true,
  approvalBlock: null,
  hourlyEstimate: null,
  dailyEstimate: null,
  overtimeEstimate: null,
  ...changes,
});
const reviewed = row(2, {
  code: null,
  locationId: 2,
  location: "Annex",
  officialStatus: "Late",
  canApprove: false,
  approval: {
    fingerprint: "2".repeat(64),
    status: "Late",
    calculation: calculation({ status: "Late", lateMinutes: 25, earlyMinutes: null }),
    officialAttendanceId: 5,
    approvedBy: "boss",
    approvedAt: "2026-06-15T15:00:00.000Z",
    verifiedNoMissingUploads: true,
  },
});
const unclear = row(3, {
  canApprove: false,
  approvalBlock: "Shift or device evidence not complete",
  calculation: calculation({
    status: "Needs review",
    clockOut: null,
    workedMinutes: null,
    regularMinutes: null,
    overtimeMinutes: null,
    lateMinutes: null,
    complete: false,
    issues: ["Check-out is incomplete", "Terminal clock was changed"],
    scans: [{ id: "s1", deviceId: 7, localAt: `${DATE} 08:00`, occurredAt: null, punchState: 0, verifyMode: 15 }],
  }),
});
const report = (
  rows: MachineAttendanceRow[],
  changes: Partial<MachineAttendanceReport> = {}
): MachineAttendanceReport => ({
  companyId: 1,
  from: DATE,
  to: DATE,
  rows,
  locations: [
    { id: 1, name: "Main" },
    { id: 2, name: "Annex" },
  ],
  people: [
    { kind: "worker", personId: 1, name: "Worker 1", code: "C1" },
    { kind: "worker", personId: 2, name: "Worker 2", code: null },
    { kind: "employee", personId: 3, name: "Clerk", code: "E3" },
  ],
  peopleTruncated: false,
  unassignedCount: 0,
  unassignedScans: [],
  ...changes,
});
async function open(rows: MachineAttendanceRow[], options: RenderPageOptions = {}, changes = {}) {
  const page = renderPage(<FactoryMachineAttendanceCard date={DATE} kind="worker" />, {
    appMode: "factory",
    company: { companyType: "factory" },
    ...options,
    api: (fake) => {
      fake.get(PATH, ({ query }) =>
        report(rows, { from: query.get("from") ?? "", to: query.get("to") ?? "", ...changes })
      );
      fake.get("/api/excel-export/appearance", {
        appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS,
        companyName: "Test Co",
      });
      options.api?.(fake);
    },
  });
  await press(page, "Open live attendance");
  return page;
}
const press = async (page: RenderedPage, name: string | RegExp) =>
  page.user.click(await screen.findByRole("button", { name }));
const set = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const people = () => screen.queryAllByText(/^Worker \d+$/).map((cell) => cell.textContent);

describe("reading the terminal days", () => {
  it("filters by name, status and location", async () => {
    await open(
      [row(1), reviewed, unclear],
      {},
      {
        unassignedCount: 2,
        unassignedScans: [
          { id: "a", deviceId: 7, deviceUserId: "0042", localAt: `${DATE} 07:55`, person: null },
          { id: "b", deviceId: 7, deviceUserId: "0043", localAt: `${DATE} 07:56`, person: "Worker 9" },
        ],
      }
    );
    await waitFor(() => expect(people()).toEqual(["Worker 1", "Worker 2", "Worker 3"]));
    expect(screen.getByText(/0042/)).toHaveTextContent("Unmapped");
    expect(screen.getByText(/0043/)).toHaveTextContent("Worker 9");
    set("Search", "c3");
    expect(people()).toEqual(["Worker 3"]);
    set("Search", "");
    set("Status", "Late");
    expect(people()).toEqual(["Worker 2"]);
    set("Status", "");
    set("Location", "2");
    expect(people()).toEqual(["Worker 2"]);
    set("Location", "1");
    set("Status", "Late");
    expect(screen.getByText(/^No scheduled personnel match/)).toBeVisible();
  });

  it("opens the scans and open questions behind a day", async () => {
    const page = await open([unclear, reviewed]);
    const [scans] = await screen.findAllByRole("button", { name: "Scans (1)" });
    await page.user.click(scans);
    expect(await screen.findByText("Terminal clock was changed")).toBeVisible();
    await page.user.click(scans);
    expect(screen.queryByText("Terminal clock was changed")).not.toBeInTheDocument();
    await page.user.click(screen.getAllByRole("button", { name: "Scans (0)" })[0]);
    expect(await screen.findByText(/2026-06-15T15:00:00.000Z/)).toBeVisible();
  });

  it("asks for a valid period, and says when the terminal days cannot be read", async () => {
    const page = await open([row(1)], { api: (api) => api.get(PATH, respond(500, { message: "Terminal offline" })) });
    expect(await screen.findByRole("alert")).toHaveTextContent("Terminal offline");
    set("From", "2026-06-20");
    expect(screen.getByRole("alert")).toHaveTextContent(/^Choose a valid period/);
    // An answer for another period is never shown as this one.
    page.api.get(PATH, report([row(1)], { from: "2026-01-01" }));
    set("From", "2026-06-14");
    expect(await screen.findByText("Attendance scope changed")).toBeVisible();
    await press(page, "Close");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("pages through long lists", async () => {
    const page = await open(Array.from({ length: 51 }, (_, index) => row(index + 1)));
    await waitFor(() => expect(people()).toHaveLength(50));
    await press(page, "Next");
    expect(people()).toEqual(["Worker 51"]);
    await press(page, "Previous");
    expect(people()).toHaveLength(50);
  });

  it("prints and exports what is listed", async () => {
    const prints = capturePrints();
    const files = captureDownloads();
    const page = await open([row(1, { name: "A <b>" }), reviewed, unclear]);
    await press(page, /^Print/);
    expect(prints[0]).toContain("A &lt;b&gt;");
    expect(prints[0]).toContain("Provisional");
    await press(page, /^Export/);
    await page.user.click(await screen.findByRole("menuitem", { name: /excel/i }));
    await waitFor(() => expect(files).toHaveLength(1));
    const rows = await workbookRows(files[0]);
    expect(rows.flat()).toEqual(expect.arrayContaining(["Approved", "Late", "Annex", 9, 25]));
  });
});

describe("changing the terminal days", () => {
  it("assigns a leave shift to the ticked people", async () => {
    const page = await open([row(1)], { api: (api) => api.post(PATH, respond(409, { message: "Overlaps" })) });
    await press(page, /^Assign shifts/);
    const form = within(
      screen.getByRole("button", { name: "Save shift assignments" }).closest("form") ?? document.body
    );
    const type = (label: RegExp, value: string) => fireEvent.change(form.getByLabelText(label), { target: { value } });
    expect(form.queryByText(/Clerk/)).not.toBeInTheDocument();
    type(/^From/, "2026-06-16");
    type(/^To/, "2026-06-17");
    type(/^Factory location/, "2");
    type(/^Shift name/, "Night");
    type(/^Day type/, "leave");
    type(/^Timezone/, "Asia/Dubai");
    type(/^Starts/, "20:30");
    type(/^Ends/, "23:00");
    type(/grace/i, "5");
    type(/^Search personnel/, "worker 2");
    await page.user.click(form.getByRole("button", { name: /^Select visible/ }));
    type(/^Search personnel/, "");
    await page.user.click(form.getByRole("checkbox", { name: /^Worker 1/ }));
    await page.user.click(form.getByRole("checkbox", { name: /^Worker 1/ }));
    for (const name of ["Sun", "Sun", "Mon"]) await page.user.click(form.getByRole("checkbox", { name }));
    await page.user.click(form.getByRole("checkbox", { name: /^Replace existing/ }));
    await page.user.click(form.getByRole("button", { name: "Save shift assignments" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Overlaps");
    expect(page.sent("POST", PATH)).toEqual([
      {
        action: "schedule",
        companyId: 1,
        people: [{ kind: "worker", personId: 2 }],
        from: "2026-06-16",
        to: "2026-06-17",
        locationId: 2,
        timezone: "Asia/Dubai",
        shiftName: "Night",
        dayKind: "leave",
        weekdays: [2, 3, 4, 5, 6, 0],
        startMinute: 1230,
        endMinute: 1380,
        graceMinutes: 5,
        breakMinutes: 0,
        halfDayMinutes: 0,
        replaceUnapproved: true,
      },
    ]);
    // A shift that is out of bounds is stopped here.
    type(/grace/i, "500");
    fireEvent.submit(screen.getByRole("button", { name: "Save shift assignments" }).closest("form") ?? document.body);
    expect(await screen.findByText(/^Check required fields/)).toBeVisible();
    await page.user.click(form.getByRole("button", { name: "Clear" }));
    expect(form.getByRole("button", { name: "Save shift assignments" })).toBeDisabled();
    expect(page.writes()).toHaveLength(1);
  });

  it("approves the ticked day once the reviewer has confirmed it", async () => {
    const page = await open([row(1), row(4)], { api: (api) => api.post(PATH, { approved: 1, alreadyApproved: 0 }) });
    const tick = async (id: number) =>
      page.user.click(await screen.findByRole("checkbox", { name: new RegExp(`Worker ${id}\\b`) }));
    await tick(1);
    await tick(4);
    await tick(4);
    const approve = screen.getByRole("button", { name: /^Approve/ });
    expect(approve).toBeDisabled();
    await page.user.click(screen.getByRole("checkbox", { name: /^I checked/ }));
    await page.user.click(approve);
    expect(await screen.findByText("1 approved; 0 already approved.")).toBeVisible();
    expect(page.sent("POST", PATH)).toEqual([
      {
        action: "approve",
        companyId: 1,
        reviews: [{ scheduleId: 1, fingerprint: "1".repeat(64) }],
        confirmNoMissingUploads: true,
        approveAbsences: false,
      },
    ]);
  });
});

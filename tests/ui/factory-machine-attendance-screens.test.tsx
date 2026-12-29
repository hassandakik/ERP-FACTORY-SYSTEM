/**
 * The attendance-terminal screens: what a reviewer must confirm before days are approved, exactly what each
 * form submits, and that every text of the factory catalog exists in Arabic and French.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  MachineAttendanceReport,
  MachineAttendanceRow,
  MachineDayStatus,
} from "@shared/factoryMachineAttendanceContract";
import type { AttendanceDeviceView } from "@shared/factoryAttendanceDeviceContract";
import { notifyInterfaceLanguage, resetInterfaceLanguage, setInterfaceLanguage } from "@/i18n/interfaceLanguageStore";
import arabic from "@/i18n/catalog/factory.ar.json";
import english from "@/i18n/catalog/factory.en.json";
import french from "@/i18n/catalog/factory.fr.json";

import { FactoryMachineAttendanceCard } from "@/pages/factory/factoryattendance/machine/FactoryMachineAttendanceCard";
import { FactoryAttendanceDevicesCard } from "@/pages/factory/factorysettings/FactoryAttendanceDevicesCard";
import { previewExportRows, previewRowTotals } from "@/pages/factory/factorypayrolltab/components/previewRowTotals";
import type { PreviewWorkerRow } from "@/pages/factory/factorypayrolltab/types";
import { ConfirmHost } from "@/components/ConfirmHost";
import { CompanyContext, type Company } from "@/contexts/CompanyContext";

const DATE = "2026-01-06"; // A past Tuesday, so approving it needs an administrator.
const fingerprint = (id: number) => String(id).repeat(64).slice(0, 64);

function row(id: number, name: string, status: MachineDayStatus, extra: Partial<MachineAttendanceRow> = {}) {
  const complete = status !== "Needs review";
  const base: MachineAttendanceRow = {
    id,
    date: DATE,
    kind: "worker",
    personId: id,
    name,
    code: "C" + id,
    locationId: 1,
    location: "Main",
    shiftName: "Day",
    dayKind: "work",
    timezone: "Asia/Beirut",
    calculation: {
      status,
      clockIn: status === "Present" ? DATE + "T06:00:00.000Z" : null,
      clockOut: status === "Present" ? DATE + "T15:00:00.000Z" : null,
      workedMinutes: 540,
      regularMinutes: 480,
      overtimeMinutes: 60,
      lateMinutes: 0,
      earlyMinutes: 0,
      breakMinutes: 0,
      shiftStartAt: null,
      shiftEndAt: null,
      complete,
      issues: complete ? [] : ["Check-out is incomplete"],
      scans: [],
    },
    officialStatus: null,
    approval: null,
    changedAfterApproval: false,
    fingerprint: fingerprint(id),
    canApprove: complete,
    approvalBlock: complete ? null : "Shift or device evidence not complete",
    hourlyEstimate: null,
    dailyEstimate: null,
    overtimeEstimate: null,
  };
  return { ...base, ...extra };
}

let report: MachineAttendanceReport;
let devices: AttendanceDeviceView;
let postResult: Record<string, unknown>;

const company = { id: 7, companyType: "factory", role: "Owner", assignedLocationId: null, name: "Factory" } as Company;
const posted: unknown[] = [];

/** The network is the only thing replaced; the pages, dialogs and company context are the real ones. */
async function answer(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = String(input);
  if (init?.method === "POST" && /machine-attendance|attendance-devices/.test(url)) {
    posted.push(JSON.parse(String(init.body)));
    return Response.json(postResult);
  }
  if (url.includes("machine-attendance")) return Response.json(report);
  if (url.includes("attendance-devices")) return Response.json(devices);
  return Response.json([]);
}

function renderScreen(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const session = {
    selectedCompany: company,
    companies: [company],
    isLoading: false,
    isCheckingCompanySession: false,
    error: null,
    selectCompany: async () => true,
  };
  return render(
    <QueryClientProvider client={client}>
      <CompanyContext.Provider value={session}>
        {ui}
        <ConfirmHost />
      </CompanyContext.Provider>
    </QueryClientProvider>
  );
}

async function openAttendance() {
  renderScreen(<FactoryMachineAttendanceCard date={DATE} kind="worker" />);
  fireEvent.click(screen.getByRole("button", { name: "Open live attendance" }));
  await screen.findByText("Rima");
}

beforeEach(() => {
  posted.length = 0;
  vi.stubGlobal("fetch", vi.fn(answer));
  postResult = { approved: 1 };
  report = {
    companyId: 7,
    from: DATE,
    to: DATE,
    rows: [row(1, "Rima", "Present"), row(2, "Sami", "Absent"), row(3, "Nour", "Needs review")],
    locations: [{ id: 1, name: "Main" }],
    people: [{ kind: "worker", personId: 1, name: "Rima", code: "C1" }],
    peopleTruncated: false,
    unassignedCount: 0,
    unassignedScans: [],
  };
  devices = {
    companyId: 7,
    devices: [],
    locations: [{ id: 1, name: "Main" }],
    people: [{ id: 4, kind: "worker", name: "Rima", code: null }],
    peopleTruncated: false,
    mappings: [],
    mappingsMore: false,
    unknownPins: [{ deviceUserId: "0007", count: 3 }],
  };
});
afterEach(() => {
  vi.unstubAllGlobals();
  resetInterfaceLanguage();
});

describe("machine attendance review", () => {
  it("shows each day in the terminal's timezone and only lets complete days be selected", async () => {
    await openAttendance();
    expect(screen.getByText(/01\/06, 08:00/)).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: `Select Rima ${DATE}` })).toHaveProperty("disabled", false);
    expect(screen.getByRole("checkbox", { name: `Select Nour ${DATE}` })).toHaveProperty("disabled", true);
  });

  it("never bulk-selects absences and submits exactly the evidence that was reviewed", async () => {
    await openAttendance();
    fireEvent.click(screen.getByRole("button", { name: "Select ready (excluding absences)" }));
    expect(screen.getByText("1 selected (max 100)")).toBeTruthy();
    const approve = screen.getByRole("button", { name: "Approve attendance into official register" });
    expect(approve).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByRole("checkbox", { name: /I checked terminal synchronization/ }));
    expect(approve).toHaveProperty("disabled", true); // still needs the administrator
    fireEvent.change(screen.getByLabelText("Admin username"), { target: { value: "boss" } });
    fireEvent.change(screen.getByLabelText("Admin password"), { target: { value: "secret" } });
    fireEvent.click(approve);
    await screen.findByText("1 approved; 0 already approved.");
    expect(posted).toEqual([
      {
        action: "approve",
        companyId: 7,
        reviews: [{ scheduleId: 1, fingerprint: fingerprint(1) }],
        confirmNoMissingUploads: true,
        approveAbsences: false,
        adminUsername: "boss",
        adminPassword: "secret",
      },
    ]);
    expect(screen.queryByLabelText("Admin password")).toBeNull();
  });

  it("asks for a separate confirmation of absences and resets it when the selection changes", async () => {
    await openAttendance();
    fireEvent.click(screen.getByRole("checkbox", { name: `Select Sami ${DATE}` }));
    fireEvent.click(screen.getByRole("checkbox", { name: /I checked terminal synchronization/ }));
    fireEvent.change(screen.getByLabelText("Admin username"), { target: { value: "boss" } });
    fireEvent.change(screen.getByLabelText("Admin password"), { target: { value: "secret" } });
    const approve = screen.getByRole("button", { name: "Approve attendance into official register" });
    expect(approve).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByRole("checkbox", { name: /independently verified each selected absence/ }));
    expect(approve).toHaveProperty("disabled", false);
    fireEvent.click(screen.getByRole("checkbox", { name: `Select Rima ${DATE}` }));
    expect(approve).toHaveProperty("disabled", true);
  });

  it("blocks approval when the evidence changes after it was ticked", async () => {
    await openAttendance();
    fireEvent.click(screen.getByRole("checkbox", { name: `Select Rima ${DATE}` }));
    report = { ...report, rows: [row(1, "Rima", "Present", { fingerprint: fingerprint(9) })] };
    fireEvent.click(screen.getByRole("button", { name: "Refresh scans" }));
    await screen.findByText("Selected evidence or filters changed. Clear selection and review again.");
    fireEvent.click(screen.getByRole("checkbox", { name: /I checked terminal synchronization/ }));
    expect(screen.getByRole("button", { name: "Approve attendance into official register" })).toHaveProperty(
      "disabled",
      true
    );
  });

  it("submits a shift assignment as minutes and numbers", async () => {
    postResult = { created: 1, replaced: 0 };
    await openAttendance();
    fireEvent.click(screen.getByRole("button", { name: "Assign shifts / leave / holidays" }));
    const save = screen.getByRole("button", { name: "Save shift assignments" });
    expect(save).toHaveProperty("disabled", true);
    fireEvent.change(screen.getByLabelText("Factory location"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Starts"), { target: { value: "22:30" } });
    fireEvent.change(screen.getByLabelText("Ends"), { target: { value: "06:00" } });
    fireEvent.change(screen.getByLabelText("Minimum break (minutes)"), { target: { value: "30" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Sun" }));
    fireEvent.click(screen.getByRole("button", { name: "Select visible (max 100)" }));
    fireEvent.click(save);
    await screen.findByText("1 scheduled, 0 replaced.");
    expect(posted).toEqual([
      {
        action: "schedule",
        companyId: 7,
        people: [{ kind: "worker", personId: 1 }],
        from: DATE,
        to: DATE,
        locationId: 1,
        timezone: "Asia/Beirut",
        shiftName: "Day",
        dayKind: "work",
        weekdays: [1, 2, 3, 4, 5, 6],
        startMinute: 1350,
        endMinute: 360,
        graceMinutes: 10,
        breakMinutes: 30,
        halfDayMinutes: 0,
        replaceUnapproved: false,
      },
    ]);
  });

  it("shows statuses and reasons in Arabic while filtering on the server's words", async () => {
    setInterfaceLanguage("ar");
    renderScreen(<FactoryMachineAttendanceCard date={DATE} kind="worker" />);
    act(() => notifyInterfaceLanguage());
    fireEvent.click(
      await screen.findByRole("button", { name: arabic["factory.machineAttendance.openLiveAttendance"] })
    );
    await screen.findByText("Nour");
    const status = screen.getByLabelText(arabic["factory.factoryMachineAttendanceCard.status"]);
    fireEvent.change(status, { target: { value: "Needs review" } });
    expect(screen.queryByText("Rima")).toBeNull();
    const table = screen.getByRole("table");
    expect(within(table).getByText(arabic["factory.machineAttendance.statusNeedsReview"])).toBeTruthy();
    fireEvent.click(within(table).getByRole("button", { name: /0/ }));
    expect(screen.getByText(arabic["factory.machineAttendance.reasonNoCheckOut"])).toBeTruthy();
    expect(screen.getByText(arabic["factory.machineAttendance.reasonIncompleteEvidence"])).toBeTruthy();
  });
});

describe("attendance devices", () => {
  const device = {
    id: 5,
    serialNumber: "SN1",
    name: "Gate",
    locationId: 1,
    model: "SpeedFace-V5L",
    firmwareVersion: null,
    timezone: "Asia/Beirut",
    enabled: false,
    online: false,
    lastSeenAt: null,
    lastSyncAt: null,
  };

  it("registers a terminal, opens it and shows its credential until it is dismissed", async () => {
    postResult = { deviceId: 5, credential: "one-time-key" };
    renderScreen(<FactoryAttendanceDevicesCard />);
    fireEvent.click(screen.getByRole("button", { name: "Manage devices" }));
    await screen.findByRole("option", { name: "Main" });
    fireEvent.change(screen.getByLabelText("Machine name"), { target: { value: "Gate" } });
    fireEvent.change(screen.getByLabelText("Serial number"), { target: { value: "SN1" } });
    fireEvent.change(screen.getByLabelText("Factory location"), { target: { value: "1" } });
    devices = { ...devices, devices: [device] };
    fireEvent.click(screen.getByRole("button", { name: "Register disabled device" }));
    expect(await screen.findByDisplayValue("one-time-key")).toBeTruthy();
    expect(posted).toEqual([
      {
        action: "register",
        companyId: 7,
        name: "Gate",
        serialNumber: "SN1",
        locationId: 1,
        model: "SpeedFace-V5L",
        timezone: "Asia/Beirut",
      },
    ]);
    expect(await screen.findByText("Disabled")).toBeTruthy();
    expect(screen.getByLabelText("Machine name")).toHaveProperty("value", "");
    fireEvent.click(screen.getByRole("button", { name: "Dismiss credential" }));
    expect(screen.queryByDisplayValue("one-time-key")).toBeNull();
  });

  it("links an unknown PIN with its leading zeroes and asks before retiring one", async () => {
    const mapping = { id: 9, deviceUserId: "0001", workerId: 4, employeeId: null, active: true };
    devices = {
      ...devices,
      devices: [device],
      mappings: [{ ...mapping, workerName: "Rima", employeeFirstName: null, employeeLastName: null }],
    };
    postResult = { added: 1, existing: 0 };
    renderScreen(<FactoryAttendanceDevicesCard />);
    fireEvent.click(screen.getByRole("button", { name: "Manage devices" }));
    await screen.findByRole("option", { name: "Gate — SN1" });
    fireEvent.change(screen.getByLabelText("Manage registered machine"), { target: { value: "5" } });
    const pin = await screen.findByRole("button", { name: "0007 (3)" });
    await waitFor(() => expect(pin).toHaveProperty("disabled", false));
    fireEvent.click(pin);
    fireEvent.change(screen.getByLabelText("Link to"), { target: { value: "worker:4" } });
    fireEvent.click(screen.getByRole("button", { name: "Link personnel" }));
    await screen.findByText("1 mappings added; 0 already linked.");
    fireEvent.click(screen.getByRole("button", { name: "Retire" }));
    const question = await screen.findByRole("alertdialog", { name: "Retire this PIN permanently?" });
    fireEvent.click(within(question).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(posted).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Retire" }));
    const again = await screen.findByRole("alertdialog", { name: "Retire this PIN permanently?" });
    fireEvent.click(within(again).getByRole("button", { name: /confirm|continue|delete|yes/i }));
    await waitFor(() => expect(posted).toHaveLength(2));
    expect(posted).toEqual([
      {
        action: "map",
        companyId: 7,
        deviceId: 5,
        mappings: [{ deviceUserId: "0007", kind: "worker", personId: 4 }],
      },
      { action: "retire", companyId: 7, deviceId: 5, mappingId: 9 },
    ]);
  });
});

describe("payroll preview totals", () => {
  const preview: PreviewWorkerRow = {
    id: 1,
    employeeCode: "",
    name: "Rima",
    position: null,
    base: 100,
    bonus: 5,
    overtimePay: 10,
    transportMonthly: 30,
    presentDays: 15,
    absentDays: 0,
    totalWorkingDays: 30,
    presentDates: [],
    absentDates: [],
    halfDayDates: [],
    pendingDeductions: 4,
    machineAttendanceFingerprint: "f",
    transport: 0,
    advanceDeduction: 0,
    totalAdvanceBalance: 0,
    pendingAdvances: [],
    pendingDeductionRecords: [],
    outstandingLoans: [],
    totalLoanBalance: 0,
    net: 0,
  };

  it("uses one calculation for the header, the row and the export", () => {
    const overrides = { transportOverrides: { 1: "60" }, advanceOverrides: { 1: "7" } };
    expect(previewRowTotals(preview, overrides).net).toBe(100 + 5 + 10 + 30 - 7 - 4);
    expect(previewExportRows([preview], overrides)).toEqual([
      {
        employeeCode: null,
        name: "Rima",
        position: null,
        presentDays: 15,
        totalWorkingDays: 30,
        absentDays: 0,
        base: 100,
        bonus: 5,
        overtimePay: 10,
        transportMonthly: 60,
        transportPaid: 30,
        salaryDeduction: 4,
        advanceDeduction: 7,
        net: 134,
      },
    ]);
  });

  it("shows the server's transport until the monthly amount is changed", () => {
    const row = { ...preview, transport: 14.99 };
    expect(previewRowTotals(row, { transportOverrides: { 1: "30.00" }, advanceOverrides: {} }).transportPaid).toBe(
      14.99
    );
    expect(previewRowTotals(row, { transportOverrides: { 1: "" }, advanceOverrides: {} }).transportPaid).toBe(0);
  });
});

describe("factory catalog", () => {
  const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
  it.each([
    ["Arabic", arabic as Record<string, string>],
    ["French", french as Record<string, string>],
  ])("has every key with the same placeholders in %s", (_language, catalog) => {
    expect(Object.keys(catalog).sort()).toEqual(Object.keys(english).sort());
    for (const [key, text] of Object.entries(english)) {
      expect(placeholders(catalog[key]), key).toEqual(placeholders(text));
    }
  });
});

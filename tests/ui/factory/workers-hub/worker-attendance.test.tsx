/** Workers hub, Attendance: marking one day for every worker, range sheets, and a run of days for one worker. */
import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import FactoryAttendance from "@/pages/factory/workers-hub/FactoryAttendance";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../../pageHarness";
import { captureDownloads, capturePrints, readWorkbook } from "../downloads";
import { pickOption } from "../pickers";

const DAY = "/api/factory/attendance";
const BULK = `${DAY}/bulk`;
const RANGE = `${DAY}/range`;
const worker = (id: number, fullName: string, changes = {}) => ({
  id,
  fullName,
  employeeCode: `HMD00${id}`,
  department: "Sorting",
  position: null,
  shiftType: null,
  active: true,
  ...changes,
});
const workers = [
  worker(2, "Bruno Keza", { position: "Press" }),
  worker(1, "Alice Uwase"),
  worker(5, "Zoe NoCode", { employeeCode: null, department: null }),
  worker(6, "Aimé NoCode", { employeeCode: null }),
  worker(9, "Left Last Year", { active: false }),
];
const mark = (workerId: number, attendanceDate: string, status: string, notes: string | null = null) => ({
  id: workerId * 100 + Number(attendanceDate.slice(8)),
  workerId,
  attendanceDate,
  shift: null,
  status,
  notes,
});
const click = async (page: RenderedPage, testId: string) => page.user.click(await screen.findByTestId(testId));
const fill = (testId: string, value: string) => fireEvent.change(screen.getByTestId(testId), { target: { value } });
async function choose(page: RenderedPage, item: string) {
  await click(page, "button-actions-dropdown");
  await click(page, item);
}
const open = ({ api, ...options }: RenderPageOptions = {}) =>
  renderPage(<FactoryAttendance />, {
    appMode: "factory",
    company: { companyType: "factory" },
    ...options,
    api: (fake) => {
      fake.get(DAY, {
        workers,
        attendance: [mark(1, "2026-06-15", "Late", "Traffic"), mark(2, "2026-06-15", "Absent")],
      });
      fake.get("/api/factory/workers", workers.slice(0, 2));
      fake.get("/api/factory/settings", {});
      api?.(fake);
    },
  });
const names = () => screen.queryAllByTestId(/^text-worker-name-\d+$/).map((cell) => cell.textContent);

beforeEach(() => window.history.replaceState(null, "", "/factory/workers"));

describe("one day", () => {
  it("lists the workers behind the card that was clicked, and everyone on a second click", async () => {
    const page = open();
    await screen.findByTestId("stat-absent");
    await waitFor(() => expect(names().length).toBeGreaterThan(1));
    const everyone = names();
    const absent = screen.getByRole("button", { name: /^Absent/ });
    await page.user.click(absent);
    await waitFor(() => expect(names()).toEqual([expect.stringContaining("Bruno Keza")]));
    expect(absent).toHaveAttribute("aria-pressed", "true");
    await page.user.click(absent);
    await waitFor(() => expect(names()).toEqual(everyone));
    await page.user.click(screen.getByRole("button", { name: /^Other/ }));
    await waitFor(() => expect(names()).toEqual([expect.stringContaining("Alice Uwase")]));
    await page.user.click(screen.getByRole("button", { name: /^Total/ }));
    await waitFor(() => expect(names()).toEqual(everyone));
  });

  it("opens on the day in the link, and forgets it afterwards", async () => {
    window.history.replaceState(null, "", "/factory/payroll-hub?section=workers&tab=attendance&date=2026-06-10");
    const page = open();
    await screen.findByTestId("stat-absent");
    expect(page.api.callsTo("GET", DAY)[0]?.query.get("date")).toBe("2026-06-10");
    expect(window.location.search).toBe("?section=workers&tab=attendance");
  });

  it("lists active workers by code and saves what was marked", async () => {
    const page = open({ api: (api) => api.post(BULK, respond(500, { message: "Busy" })) });
    await screen.findByTestId("select-status-1");
    expect(names()).toEqual(["Alice Uwase", "Bruno Keza", "Aimé NoCode", "Zoe NoCode"]);
    await pickOption(page, "select-status-5", "Half Day");
    await pickOption(page, "select-status-mobile-6", "Leave");
    fill("input-notes-mobile-6", "Family");
    await click(page, "button-save-attendance");
    expect(await screen.findByText("Save failed")).toBeInTheDocument();
    page.api.post(BULK, { success: true });
    await click(page, "button-save-attendance-sticky");
    expect(await screen.findByText("Saved for 2026-06-15")).toBeInTheDocument();
    const saved = { attendanceDate: "2026-06-15" };
    expect(page.sent("POST", BULK).at(-1)).toEqual({
      records: [
        { ...saved, workerId: 2, status: "Absent" },
        { ...saved, workerId: 1, status: "Late", notes: "Traffic" },
        { ...saved, workerId: 5, status: "Half Day" },
        { ...saved, workerId: 6, status: "Leave", notes: "Family" },
      ],
    });
  });

  it("finds workers by name, code or status", async () => {
    const page = open();
    await screen.findByTestId("select-status-1");
    fill("input-attendance-worker-search", "press");
    expect(names()).toEqual(["Bruno Keza"]);
    fill("input-attendance-worker-search", "hmd001");
    expect(names()).toEqual(["Alice Uwase"]);
    fill("input-attendance-worker-search", "");
    await pickOption(page, "select-attendance-status-filter", "Absent");
    expect(names()).toEqual(["Bruno Keza"]);
    await pickOption(page, "select-attendance-status-filter", "Other");
    expect(names()).toEqual(["Alice Uwase"]);
    await pickOption(page, "select-attendance-status-filter", "Present");
    expect(names()).toEqual(["Aimé NoCode", "Zoe NoCode"]);
    fill("input-attendance-worker-search", "nobody");
    await page.user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(names()).toHaveLength(4);
  });

  it("marks everybody at once and can start over", async () => {
    const page = open();
    await screen.findByTestId("select-status-1");
    await choose(page, "menu-mark-all-absent");
    expect(screen.getByTestId("select-status-1")).toHaveTextContent("Absent");
    await choose(page, "menu-mark-all-present");
    expect(screen.getByTestId("select-status-2")).toHaveTextContent("Present");
    expect(screen.getByTestId("input-notes-1")).toHaveValue("Traffic");
    await choose(page, "menu-reset");
    expect(screen.getByTestId("input-notes-1")).toHaveValue("");
  });

  it("asks an administrator to approve a change to a past day", async () => {
    const page = open({ role: "Manager", api: (api) => api.post(BULK, { success: true }) });
    await screen.findByTestId("select-status-1");
    fill("input-attendance-date", "2026-06-12");
    expect(await screen.findByText(/^Earlier date/)).toBeVisible();
    await waitFor(() => expect(page.api.callsTo("GET", DAY).at(-1)?.query.get("date")).toBe("2026-06-12"));
    await screen.findByTestId("select-status-1");
    await click(page, "button-save-attendance");
    await page.user.type(await screen.findByTestId("input-attendance-admin-username"), "boss");
    await page.user.type(screen.getByTestId("input-attendance-admin-password"), "secret");
    expect(page.writes()).toEqual([]);
    await click(page, "button-confirm-attendance-admin-approval");
    expect(await screen.findByText("Saved for 2026-06-12")).toBeInTheDocument();
    expect(page.sent("POST", BULK)[0]).toMatchObject({ adminUsername: "boss", adminPassword: "secret" });
  });

  it("offers to try again when the day cannot be read, instead of saying there are no workers", async () => {
    const page = open({ api: (api) => api.get(DAY, respond(500, { message: "Busy" })) });
    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(screen.queryByText("No active workers found for this company.")).not.toBeInTheDocument();
    expect(screen.getByTestId("button-save-attendance")).toBeDisabled();
    page.api.get(DAY, { workers: [], attendance: [] });
    await page.user.click(retry);
    expect(await screen.findByText("No active workers found for this company.")).toBeVisible();
  });
});

describe("sheets", () => {
  it("prints and exports the weekly sheets in the chosen language", async () => {
    const prints = capturePrints();
    const files = captureDownloads();
    const page = open();
    await screen.findByTestId("select-status-1");
    await choose(page, "menu-print-blank");
    await click(page, "button-print-english");
    await choose(page, "menu-export-pdf");
    await click(page, "button-print-arabic");
    await waitFor(() => expect(prints).toHaveLength(2));
    expect(prints[0]).toContain("Bruno Keza");
    expect(prints[0]).not.toContain("Left Last Year");
    expect(prints[1]).toContain("Traffic");
    for (const item of ["menu-export-excel-blank", "menu-export-excel"]) {
      await choose(page, item);
      await click(page, "button-print-english");
    }
    await waitFor(() => expect(files).toHaveLength(2));
    const book = await readWorkbook(files[1]);
    expect(book["Active Workers"].flat()).toContain("Alice Uwase");
    expect(book["Inactive Workers"].flat()).toContain("Left Last Year");
  });

  it("prints and exports a range of days", async () => {
    const prints = capturePrints();
    const files = captureDownloads();
    const page = open({ api: (api) => api.get(RANGE, respond(500, { message: "Busy" })) });
    await click(page, "button-range-print");
    await click(page, "button-range-english");
    expect(await screen.findByText("Print failed")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("button-range-export-excel")).toBeEnabled());
    await click(page, "button-range-export-excel");
    await click(page, "button-range-english");
    expect(await screen.findByText("Export failed")).toBeInTheDocument();
    page.api.get(RANGE, { workers, attendance: [mark(1, "2026-06-15", "Absent"), mark(1, "2026-06-14", "Late")] });
    await waitFor(() => expect(screen.getByTestId("button-range-print")).toBeEnabled());
    await click(page, "button-range-print");
    await click(page, "button-range-arabic");
    await waitFor(() => expect(prints).toHaveLength(1));
    expect(prints[0]).toContain("كشف الحضور");
    expect(prints[0]).not.toContain("Left Last Year");
    for (const lang of ["english", "arabic"]) {
      await waitFor(() => expect(screen.getByTestId("button-range-export-excel")).toBeEnabled());
      await click(page, "button-range-export-excel");
      await click(page, `button-range-${lang}`);
    }
    await waitFor(() => expect(files).toHaveLength(2));
    expect(files[0].name).toBe("attendance-range-2026-06-15-to-2026-06-15.xlsx");
    expect(Object.keys(await readWorkbook(files[0]))).toEqual(["Active Workers", "Inactive Workers"]);
    expect(Object.keys(await readWorkbook(files[1]))).toEqual(["نشط", "غير نشط"]);
  });

  it("closes the language question without printing", async () => {
    const prints = capturePrints();
    const page = open();
    await screen.findByTestId("select-status-1");
    await choose(page, "menu-print-blank");
    await screen.findByTestId("dialog-print-language");
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("dialog-print-language")).not.toBeInTheDocument());
    await click(page, "button-range-print");
    await screen.findByTestId("dialog-range-language");
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("dialog-range-language")).not.toBeInTheDocument());
    expect(prints).toHaveLength(0);
  });
});

describe("one worker", () => {
  const PERSON = `${DAY}/worker/1`;
  async function openPerson(options: RenderPageOptions = {}) {
    window.history.replaceState(null, "", "/factory/workers?mode=perWorker");
    const page = open(options);
    await click(page, "select-worker");
    await page.user.click(await screen.findByRole("option", { name: /Alice Uwase/ }));
    fill("input-start-date", "2026-06-08");
    return page;
  }
  const present = () => screen.getByTestId("stat-pw-present");

  it("ticks the days present, keeping how each was marked", async () => {
    const page = await openPerson({
      api: (api) =>
        api
          .get(PERSON, [
            mark(1, "2026-06-08", "Late"),
            mark(1, "2026-06-09", "Absent"),
            mark(1, "2026-06-10", "Present"),
          ])
          .post(BULK, respond(500, { message: "Busy" })),
    });
    // Sunday the 14th counts as present unless marked otherwise.
    await waitFor(() => expect(present()).toHaveTextContent("3"));
    await click(page, "button-select-all");
    expect(present()).toHaveTextContent("8");
    await click(page, "button-deselect-all");
    expect(screen.getByTestId("stat-pw-absent")).toHaveTextContent("8");
    await click(page, "checkbox-date-2026-06-08");
    await click(page, "row-date-2026-06-09");
    await click(page, "button-save-per-worker");
    expect(await screen.findByText("Save failed")).toBeInTheDocument();
    page.api.post(BULK, { success: true });
    await click(page, "button-save-per-worker");
    expect(await screen.findByText("8 days saved for this worker.")).toBeInTheDocument();
    const status = (day: number) => ["Late", "Present"][day - 8] ?? "Absent";
    expect(page.sent("POST", BULK).at(-1)).toEqual({
      records: [8, 9, 10, 11, 12, 13, 14, 15].map((day) => ({
        workerId: 1,
        attendanceDate: `2026-06-${String(day).padStart(2, "0")}`,
        status: status(day),
      })),
    });
    await page.user.click(screen.getByRole("button", { name: "Back to Attendance" }));
    expect(await screen.findByTestId("select-status-1")).toBeInTheDocument();
    expect(window.location.search).toBe("");
  });

  it("asks an administrator to approve past days", async () => {
    const page = await openPerson({
      role: "Manager",
      api: (api) => api.get(PERSON, []).post(BULK, { success: true }),
    });
    fill("input-end-date", "2026-06-09");
    await waitFor(() => expect(screen.getByTestId("button-save-per-worker")).toBeEnabled());
    await click(page, "button-save-per-worker");
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText("2 earlier dates (2026-06-08 to 2026-06-09)")).toBeVisible();
    await page.user.type(dialog.getByTestId("input-attendance-admin-username"), "boss");
    await page.user.type(dialog.getByTestId("input-attendance-admin-password"), "secret");
    await page.user.click(dialog.getByRole("button", { name: "Approve & save" }));
    expect(await screen.findByText("2 days saved for this worker.")).toBeInTheDocument();
    expect(page.sent("POST", BULK)[0]).toMatchObject({ adminUsername: "boss", adminPassword: "secret" });
  });

  it("lets an owner correct a past Sunday alone, without approval", async () => {
    const page = await openPerson({ role: "Owner", api: (api) => api.get(PERSON, []).post(BULK, { success: true }) });
    await waitFor(() => expect(present()).toHaveTextContent("1"));
    await click(page, "checkbox-date-2026-06-14");
    await click(page, "button-save-per-worker");
    expect(await screen.findByText("1 days saved for this worker.")).toBeInTheDocument();
    expect(page.sent("POST", BULK)).toEqual([
      { records: [{ workerId: 1, attendanceDate: "2026-06-14", status: "Absent" }] },
    ]);
  });

  it("does not offer to save days it could not read", async () => {
    const page = await openPerson({ api: (api) => api.get(PERSON, respond(500, { message: "Busy" })) });
    const retry = await screen.findByRole("button", { name: "Try again" });
    // Saving now would have marked every weekday absent.
    expect(screen.getByTestId("button-save-per-worker")).toBeDisabled();
    page.api.get(PERSON, [mark(1, "2026-06-10", "Present")]);
    await page.user.click(retry);
    await waitFor(() => expect(screen.getByTestId("button-save-per-worker")).toBeEnabled());
    fill("input-end-date", "2026-06-01");
    expect(await screen.findByText("No dates in the selected range.")).toBeVisible();
  });
});

/** Payroll hub, employees: marking one day for everyone, and a run of days for one employee. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import FactoryEmployeeAttendanceTab from "@/pages/factory/payroll-hub/FactoryEmployeeAttendanceTab";
import { respond, type RenderedPage, type RenderPageOptions } from "../../pageHarness";
import { captureDownloads, capturePrints, workbookRows } from "../downloads";
import { pickOption } from "../pickers";
import { click, employees, fill, openTab } from "./employeeWorld";

const DAY = "/api/factory/employee-attendance";
const BULK = `${DAY}/bulk`;
const mark = (attendanceDate: string, status: string, notes: string | null = null) => ({
  id: Number(attendanceDate.slice(8)),
  employeeId: 1,
  attendanceDate,
  status,
  notes,
});
const open = (options: RenderPageOptions = {}) =>
  openTab(<FactoryEmployeeAttendanceTab />, {
    ...options,
    api: (api) => {
      api.get(DAY, { employees, attendance: [mark("2026-06-15", "Late", "Traffic")] });
      options.api?.(api);
    },
  });
async function choose(page: RenderedPage, item: string) {
  await page.user.click(await screen.findByTestId("button-actions-dropdown"));
  await page.user.click(await screen.findByTestId(item));
}

describe("one day", () => {
  it("starts from what was marked and saves every employee", async () => {
    const page = open({ api: (api) => api.post(BULK, respond(500, { message: "Busy" })) });
    expect(await screen.findByTestId("select-status-1")).toHaveTextContent("Late");
    expect(screen.getByTestId("input-notes-1")).toHaveValue("Traffic");
    await pickOption(page, "select-status-2", "Half Day");
    expect(screen.getByTestId("stat-other")).toHaveTextContent("2");
    await click(page, "button-save-attendance");
    expect(await screen.findByText("Save failed")).toBeInTheDocument();
    page.api.post(BULK, { success: true });
    await click(page, "button-save-attendance");
    expect(await screen.findByText("Attendance saved")).toBeInTheDocument();
    expect(page.sent("POST", BULK).at(-1)).toEqual({
      records: [
        { employeeId: 1, attendanceDate: "2026-06-15", status: "Late", notes: "Traffic" },
        { employeeId: 2, attendanceDate: "2026-06-15", status: "Half Day" },
      ],
    });
  });

  it("marks everybody at once and can start over", async () => {
    const page = open();
    await screen.findByTestId("select-status-1");
    await choose(page, "menu-mark-all-absent");
    expect(screen.getByTestId("stat-absent")).toHaveTextContent("2");
    await choose(page, "menu-reset");
    expect(screen.getByTestId("stat-present")).toHaveTextContent("2");
    expect(screen.getByTestId("input-notes-1")).toHaveValue("");
    fill("input-notes-2", "New");
    expect(screen.getByTestId("input-notes-2")).toHaveValue("New");
  });

  it("asks an administrator to approve a change to a past day", async () => {
    const page = open({ role: "Manager", api: (api) => api.post(BULK, { success: true }) });
    await screen.findByTestId("select-status-1");
    fill("input-attendance-date", "2026-06-12");
    await waitFor(() => expect(page.api.callsTo("GET", DAY).at(-1)?.query.get("date")).toBe("2026-06-12"));
    await screen.findByTestId("select-status-1");
    await click(page, "button-save-attendance");
    await page.user.type(await screen.findByTestId("input-attendance-admin-username"), "boss");
    await page.user.type(screen.getByTestId("input-attendance-admin-password"), "secret");
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByRole("button", { name: "Approve & save" }));
    expect(await screen.findByText("Saved for 2026-06-12")).toBeInTheDocument();
    expect(page.sent("POST", BULK)[0]).toMatchObject({
      adminUsername: "boss",
      adminPassword: "secret",
      records: [{ attendanceDate: "2026-06-12" }, { attendanceDate: "2026-06-12" }],
    });
  });

  it("prints and exports the weekly sheets in the chosen language", async () => {
    const prints = capturePrints();
    const files = captureDownloads();
    const page = open();
    await screen.findByTestId("select-status-1");
    await choose(page, "menu-print-blank");
    await click(page, "button-print-english");
    await waitFor(() => expect(prints).toHaveLength(1));
    expect(prints[0]).toContain("Bruno Uwase");
    expect(prints[0]).not.toContain("Traffic");
    await choose(page, "menu-export-pdf");
    await click(page, "button-print-arabic");
    await waitFor(() => expect(prints).toHaveLength(2));
    expect(prints[1]).toContain("تقرير الحضور الأسبوعي");
    for (const item of ["menu-export-excel-blank", "menu-export-excel"]) {
      await choose(page, item);
      await click(page, "button-print-english");
      await screen.findByTestId("button-actions-dropdown");
    }
    await waitFor(() => expect(files).toHaveLength(2));
    const cells = (await workbookRows(files[1])).flat();
    expect(cells).toContain("Alice Uwase");
  });

  it("says when the browser blocks printing", async () => {
    capturePrints(true);
    const page = open();
    await screen.findByTestId("select-status-1");
    await choose(page, "menu-print-blank");
    await click(page, "button-print-english");
    expect(await screen.findByText("Allow pop-ups to print.")).toBeInTheDocument();
  });

  it("offers to try again when the day cannot be read, and hides saving from a viewer", async () => {
    let up = false;
    const page = open({
      role: "View Only",
      api: (api) => api.get(DAY, () => (up ? { employees, attendance: [] } : respond(500, { message: "Busy" }))),
    });
    const retry = await screen.findByRole("button", { name: "Try again" });
    up = true;
    await page.user.click(retry);
    expect(await screen.findByTestId("row-employee-1")).toHaveTextContent("Alice Uwase");
    expect(screen.queryByTestId("button-save-attendance")).not.toBeInTheDocument();
  });
});

describe("one employee", () => {
  const PERSON = `${DAY}/employee/1`;
  async function openPerson(options: RenderPageOptions = {}) {
    const page = open(options);
    await click(page, "button-mode-per-employee");
    await click(page, "select-employee");
    await page.user.click(await screen.findByRole("option", { name: /Alice Uwase/ }));
    fill("input-start-date", "2026-06-08");
    return page;
  }

  it("ticks the days present, keeping how each was marked", async () => {
    const page = await openPerson({
      api: (api) =>
        api
          .get(PERSON, [mark("2026-06-08", "Late"), mark("2026-06-09", "Absent"), mark("2026-06-10", "Present")])
          .post(BULK, respond(500, { message: "Busy" })),
    });
    const present = () => screen.getByText(/^Present:/).textContent?.trim();
    await waitFor(() => expect(present()).toBe("Present: 2"));
    await click(page, "button-select-all");
    expect(present()).toBe("Present: 8");
    await click(page, "button-deselect-all");
    expect(screen.getByText(/^Absent:/)).toHaveTextContent("Absent: 8");
    for (const day of ["08", "09"]) await click(page, `day-2026-06-${day}`);
    await click(page, "button-save-per-employee");
    expect(await screen.findByText("Save failed")).toBeInTheDocument();
    page.api.post(BULK, { success: true });
    await click(page, "button-save-per-employee");
    expect(await screen.findByText("8 days saved.")).toBeInTheDocument();
    const absent = ["11", "12", "13", "14", "15"].map((day) => mark(`2026-06-${day}`, "Absent"));
    expect(page.sent("POST", BULK).at(-1)).toEqual({
      records: [
        { employeeId: 1, attendanceDate: "2026-06-08", status: "Late" },
        { employeeId: 1, attendanceDate: "2026-06-09", status: "Present" },
        { employeeId: 1, attendanceDate: "2026-06-10", status: "Absent" },
        ...absent.map(({ employeeId, attendanceDate, status }) => ({ employeeId, attendanceDate, status })),
      ],
    });
  });

  it("asks an administrator to approve past days", async () => {
    const page = await openPerson({
      role: "Manager",
      api: (api) => api.get(PERSON, []).post(BULK, { success: true }),
    });
    fill("input-end-date", "2026-06-09");
    await waitFor(() => expect(screen.getByTestId("button-save-per-employee")).toBeEnabled());
    await click(page, "button-save-per-employee");
    const dialog = within(await screen.findByRole("dialog"));
    await page.user.type(dialog.getByTestId("input-attendance-admin-username"), "boss");
    await page.user.type(dialog.getByTestId("input-attendance-admin-password"), "secret");
    await page.user.click(dialog.getByRole("button", { name: "Approve & save" }));
    expect(await screen.findByText("2 days saved.")).toBeInTheDocument();
    expect(page.sent("POST", BULK)[0]).toMatchObject({ adminUsername: "boss", adminPassword: "secret" });
  });

  it("does not offer to save days it could not read", async () => {
    let up = false;
    const page = await openPerson({
      api: (api) => api.get(PERSON, () => (up ? [mark("2026-06-10", "Present")] : respond(500, { message: "Busy" }))),
    });
    const retry = await screen.findByRole("button", { name: "Try again" });
    // Saving now would have marked every day absent.
    expect(screen.getByTestId("button-save-per-employee")).toBeDisabled();
    up = true;
    await page.user.click(retry);
    expect(await screen.findByText(/^Present:/)).toHaveTextContent("Present: 1");
    expect(screen.getByTestId("button-save-per-employee")).toBeEnabled();
  });
});

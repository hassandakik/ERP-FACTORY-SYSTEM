/** Factory workers: reading, searching and filtering the roster, what is due, and exporting the list. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { respond, type RenderedPage } from "../../pageHarness";
import { captureDownloads, workbookRows } from "../downloads";
import { pickOption, rowCells } from "../pickers";
import { amountDue, click, due, listed, openRoster, WORKERS } from "./rosterWorld";

const kpi = (name: string) => screen.getByTestId(`people-kpi-${name}`);
async function filter(page: RenderedPage, label: string, option: string) {
  await page.user.click(within(screen.getByTestId("people-filter-panel")).getByRole("combobox", { name: label }));
  await page.user.click(await screen.findByRole("option", { name: option }));
}

describe("roster", () => {
  it("lists active workers by code with their pay, and the totals of the company", async () => {
    const page = openRoster();
    await screen.findByTestId("row-worker-2");
    expect(listed()).toEqual(["2", "10", "3"]);
    expect(rowCells("row-worker-2").slice(2, 10)).toEqual([
      "Press",
      "Rwandan",
      "Kigali",
      "$300",
      "—",
      "$75.5",
      "$120.50",
      "Active",
    ]);
    expect(rowCells("row-worker-3").slice(2, 9)).toEqual(["—", "—", "Uganda", "—", "—", "—", "Paid up"]);
    expect(rowCells("row-worker-10").slice(5, 9)).toEqual(["$5,000", "$40", "—", "—"]);
    expect(kpi("total")).toHaveTextContent("4");
    expect(kpi("inactive")).toHaveTextContent("1");
    expect(kpi("total-salary")).toHaveTextContent("$5,300");
    expect(kpi("total-remaining")).toHaveTextContent("$120.50");
    expect(screen.getByTestId("dot-docs-2")).toHaveAttribute("title", "3 document(s) uploaded");
    await click(page, "row-worker-2");
    expect(page.path()).toBe("/factory/workers/2");
  });

  it("explains the amount due", async () => {
    const page = openRoster({ api: (api) => api.get(`${WORKERS}/amount-due`, { ...amountDue, 10: due(90) }) });
    await page.user.click(await screen.findByRole("button", { name: "$120.50" }));
    const breakdown = await screen.findByRole("dialog");
    for (const text of [
      "Last paid through 31 May",
      "Transport+$6.00",
      "12 / 1",
      "−$10.00",
      "−$75.50",
      "Net due$120.50",
    ])
      expect(breakdown).toHaveTextContent(text);
    await page.user.keyboard("{Escape}");
    await page.user.click(screen.getByRole("button", { name: "$90.00" }));
    expect(await screen.findByText("Payroll default calculation (no attendance records)")).toBeVisible();
    expect(page.path()).not.toContain("/factory/workers/");
  });

  it("finds workers by any of their details, and by status", async () => {
    const page = openRoster();
    await screen.findByTestId("row-worker-2");
    fireEvent.change(screen.getByTestId("input-search"), { target: { value: "loader" } });
    await waitFor(() => expect(listed()).toEqual(["10"]));
    fireEvent.change(screen.getByTestId("input-search"), { target: { value: "nobody" } });
    expect(await screen.findByText("Try adjusting your search or filters")).toBeVisible();
    fireEvent.change(screen.getByTestId("input-search"), { target: { value: "" } });
    await pickOption(page, "select-status-filter", "Inactive");
    await waitFor(() => expect(listed()).toEqual(["4"]));
    await pickOption(page, "select-status-filter", "All");
    await waitFor(() => expect(listed()).toEqual(["2", "4", "10", "3"]));
  });

  it("lists the workers behind the status card that was clicked", async () => {
    const page = openRoster();
    await screen.findByTestId("row-worker-2");
    expect(kpi("active")).toHaveAttribute("aria-pressed", "true");
    await page.user.click(kpi("inactive"));
    await waitFor(() => expect(listed()).toEqual(["4"]));
    expect(kpi("inactive")).toHaveAttribute("aria-pressed", "true");
    expect(kpi("active")).toHaveAttribute("aria-pressed", "false");
    await page.user.click(kpi("inactive"));
    await waitFor(() => expect(listed()).toEqual(["2", "4", "10", "3"]));
    await page.user.click(kpi("active"));
    await waitFor(() => expect(listed()).toEqual(["2", "10", "3"]));
    await page.user.click(kpi("total"));
    await waitFor(() => expect(listed()).toHaveLength(4));
    expect(kpi("total-salary").tagName).toBe("DIV");
  });

  it("narrows by position, place, pay and advances, each shown as a chip to remove", async () => {
    const page = openRoster();
    await screen.findByTestId("row-worker-2");
    await click(page, "button-toggle-filters");
    const cases: [string, string, string[]][] = [
      ["Position", "Press", ["2"]],
      ["Location", "Uganda", ["3"]],
      ["Salary Type", "Per Bale", ["3"]],
      ["Nationality", "Rwandan", ["2", "10"]],
      ["Salary Range", "Under $500", ["2", "3"]],
      ["Salary Range", "$5,000 and above", ["10"]],
      ["Transport", "Has transport allowance", ["10"]],
      ["Transport", "No transport allowance", ["2", "3"]],
      ["Advance", "Has outstanding advance", ["2"]],
      ["Advance", "No advance", ["10", "3"]],
    ];
    for (const [label, option, expected] of cases) {
      await filter(page, label, option);
      await waitFor(() => expect(listed()).toEqual(expected));
      await page.user.click(screen.getByRole("button", { name: "Remove filter" }));
      await waitFor(() => expect(listed()).toHaveLength(3));
    }
    await filter(page, "Position", "Press");
    await filter(page, "Advance", "Has outstanding advance");
    await click(page, "button-clear-filters");
    await waitFor(() => expect(listed()).toHaveLength(3));
  });

  it("invites the first worker when there are none", async () => {
    const page = openRoster({ api: (api) => api.get(WORKERS, []) });
    await pickOption(page, "select-status-filter", "All");
    expect(await screen.findByText("Add your first worker to get started")).toBeVisible();
  });

  it("is read-only for a viewer", async () => {
    openRoster({ role: "View Only" });
    await screen.findByTestId("row-worker-2");
    for (const id of ["button-add-worker", "button-edit-worker-2", "button-end-contract-2"])
      expect(screen.queryByTestId(id)).not.toBeInTheDocument();
  });

  it("offers neither page to a user who has both hidden", async () => {
    const factoryAccess = {
      companyId: 1,
      hasFactoryAccess: true,
      fullAccess: false,
      pageKeys: [],
      hiddenCostFields: ["hide_tab_workers_list", "hide_tab_workers_categories"],
    };
    openRoster({ factoryAccess });
    expect(await screen.findByText("No Workers pages are available for this user.")).toBeVisible();
  });
});

describe("exports", () => {
  async function exportAs(page: RenderedPage, testId: string) {
    await click(page, "button-people-export");
    await click(page, testId);
  }

  it("writes the listed workers with a fresh amount due", async () => {
    const files = captureDownloads();
    const page = openRoster();
    await screen.findByTestId("row-worker-2");
    page.api.get(`${WORKERS}/amount-due`, { 2: due(130) });
    await exportAs(page, "button-export-salaries");
    await waitFor(() => expect(files).toHaveLength(1));
    const rows = await workbookRows(files[0]);
    const line = (name: string) => rows.find((row) => row.includes(name));
    expect(line("Alice Uwase")).toEqual([1, "HMD2", "Alice Uwase", "Press", "Sorting", "Monthly", 300, 130]);
    // What is not known stays blank, never zero.
    expect(line("Bruno Keza")?.[7]).toBeNull();
    expect(line("Total Workers: 3")).toEqual(expect.arrayContaining(["TOTAL", 5300, 130]));
    await exportAs(page, "button-export-workers-pdf");
    await waitFor(() => expect(files).toHaveLength(2));
    expect(files[1].name).toMatch(/workers.salaries.*\.pdf$/i);
  });

  it("does not export salaries without the amounts due", async () => {
    const files = captureDownloads();
    const page = openRoster();
    await screen.findByTestId("row-worker-2");
    for (const [answer, message] of [
      [respond(500, { message: "Busy" }), "Could not load the current Due Today amounts"],
      [[], "Invalid Due Today amounts received"],
    ] as const) {
      page.api.get(`${WORKERS}/amount-due`, answer);
      await exportAs(page, "button-export-salaries");
      expect(await screen.findByText(message)).toBeInTheDocument();
    }
    expect(files).toHaveLength(0);
  });
});

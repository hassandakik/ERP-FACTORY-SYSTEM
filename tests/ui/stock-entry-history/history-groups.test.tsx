/** Stock Entry History, condensed view: workers, their product groups and the edits made on a whole group. */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { respond } from "../pageHarness";
import {
  BULK_ASSIGN,
  BULK_DATE,
  expandWorker,
  historyBale,
  historyGroup,
  historyPage,
  isGroupRead,
  renderHistory,
} from "./historyPage";

const bales = [historyBale({ id: 11 }), historyBale({ id: 12, status: "SOLD", finalizedAt: null })];

/** The list holds one group; its bales are read on demand. */
function oneGroup(members: () => object = () => historyPage([historyGroup({ bales })])) {
  return (request: Parameters<typeof isGroupRead>[0]) =>
    isGroupRead(request) ? members() : historyPage([historyGroup()]);
}
const groupRow = () => screen.getByTestId(/^row-group-/);

describe("condensed worker rows", () => {
  it("adds up each worker's groups and compares them with the day's target", async () => {
    renderHistory(
      () =>
        historyPage([
          historyGroup({ baleCount: 2, totalWeight: "50.5" }),
          historyGroup({ productId: 8, productName: "Jeans", articleCode: null, baleCount: 5, totalWeight: "120" }),
          historyGroup({ workerId: 2, workerName: "Bob", baleCount: 4, totalWeight: "99" }),
          historyGroup({ workerId: null, workerName: null, baleCount: 1, totalWeight: "20.123" }),
        ]),
      {
        api: (api) => {
          const row = {
            personType: "worker",
            code: null,
            category: "Press",
            status: "Present",
            notes: "",
            active: true,
          };
          api.get("/api/factory/staff-tracking", {
            page: "production",
            periodType: "daily",
            periodStart: "2026-06-15",
            periodEnd: "2026-06-15",
            rows: [
              { ...row, personId: 1, name: "Alice", targetBales: 6, producedBales: 7 },
              { ...row, personId: 2, name: "Bob", targetBales: 10, producedBales: 4 },
              { ...row, personId: 3, name: "Carol", targetBales: 3, producedBales: null },
              { ...row, personId: 4, name: "Dan", targetBales: null, producedBales: 0 },
            ],
          });
        },
      }
    );
    const cells = (key: string) =>
      within(screen.getByTestId(`row-worker-${key}`))
        .getAllByRole("cell")
        .slice(1)
        .map((cell) => cell.textContent);
    await screen.findByText("+1");
    expect(cells("1")).toEqual(["1", "Alice", "6", "+1", "7", "170.5"]);
    expect(cells("2")).toEqual(["1", "Bob", "10", "-6", "4", "99"]);
    // Has a target but recorded nothing: listed so the shortage shows.
    expect(cells("3")).toEqual(["1", "Carol", "3", "-3", "0", "0"]);
    expect(cells("unassigned")).toEqual(["—", "Unassigned", "—", "—", "1", "20.123"]);
    expect(screen.queryByTestId("row-worker-4")).toBeNull();
  });

  it("opens a worker, then a product group, down to its bales, and folds them again", async () => {
    const page = renderHistory(oneGroup());
    await expandWorker(page, "1");
    expect(groupRow()).toHaveTextContent("Shirts(SH-1)");
    expect(groupRow()).toHaveTextContent("Press hall");
    expect(within(groupRow()).getByText("50.5")).toBeInTheDocument();
    expect(within(groupRow()).getByText("25.25")).toBeInTheDocument();

    await page.user.click(within(groupRow()).getByText("Press hall"));
    const bale = await screen.findByTestId("row-bale-11");
    expect(bale).toHaveTextContent("REF-11");
    expect(bale).toHaveTextContent("25.25");
    expect(screen.getByTestId("row-bale-12")).toHaveTextContent(/SOLD—$/);
    const [read] = page.api.calls.filter(isGroupRead);
    expect(Object.fromEntries(read.query)).toMatchObject({
      startDate: "2026-06-15",
      endDate: "2026-06-15",
      workerId: "1",
      productId: "7",
      locationId: "3",
      groupLabels: JSON.stringify(["Alice", "Shirts", "SH-1"]),
    });

    await page.user.click(within(groupRow()).getByText("Press hall"));
    expect(screen.queryByTestId("row-bale-11")).toBeNull();
    await expandWorker(page, "1");
    expect(screen.queryByTestId(/^row-group-/)).toBeNull();
  });
});

describe("editing a whole group", () => {
  async function editDate(page: ReturnType<typeof renderHistory>, value: string) {
    await expandWorker(page, "1");
    await page.user.click(within(groupRow()).getByTitle("Click to edit date"));
    const input = screen.getByLabelText("Date", { selector: "input" });
    fireEvent.change(input, { target: { value } });
    return input;
  }

  it("moves every bale the group holds now to the new date", async () => {
    const page = renderHistory(oneGroup());
    const input = await editDate(page, "2026-06-14");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(await screen.findByText("Updated date for 2 bale(s).")).toBeInTheDocument();
    expect(page.sent("PATCH", BULK_DATE)).toEqual([{ ids: [11, 12], stockEntryDate: "2026-06-14" }]);
    await waitFor(() => expect(screen.queryByLabelText("Date", { selector: "input" })).toBeNull());
  });

  it("sends nothing on Escape, or when the date was not changed", async () => {
    const page = renderHistory(oneGroup());
    const input = await editDate(page, "2026-06-14");
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByLabelText("Date", { selector: "input" })).toBeNull();
    for (const leave of [
      (field: HTMLElement) => fireEvent.keyDown(field, { key: "Enter" }),
      (field: HTMLElement) => fireEvent.blur(field),
    ]) {
      await page.user.click(within(groupRow()).getByTitle("Click to edit date"));
      leave(screen.getByLabelText("Date", { selector: "input" }));
      expect(screen.queryByLabelText("Date", { selector: "input" })).toBeNull();
    }
    expect(page.writes()).toEqual([]);
  });

  it("shows why the server refused the new date and keeps the field open", async () => {
    const page = renderHistory(oneGroup(), {
      api: (api) => {
        api.patch(BULK_DATE, respond(409, { message: "Payroll for this date is closed" }));
      },
    });
    fireEvent.blur(await editDate(page, "2026-06-14"));
    expect(await screen.findByText("Update failed")).toBeInTheDocument();
    expect(screen.getByText(/Payroll for this date is closed/)).toBeInTheDocument();
    expect(screen.getByLabelText("Date", { selector: "input" })).toHaveValue("2026-06-14");
  });

  async function reassignToBob(page: ReturnType<typeof renderHistory>) {
    await expandWorker(page, "1");
    await page.user.click(within(groupRow()).getByRole("button", { name: "Reassign" }));
    // Carol has left, so she is not offered.
    expect(screen.queryByRole("option", { name: "Carol" })).toBeNull();
    await page.user.click(screen.getByRole("option", { name: "Bob" }));
  }

  it("gives the group's bales to another worker", async () => {
    const page = renderHistory(oneGroup());
    await reassignToBob(page);
    expect(await screen.findByText("Worker updated for 2 bale(s).")).toBeInTheDocument();
    expect(page.sent("PATCH", BULK_ASSIGN)).toEqual([{ baleIds: [11, 12], workerId: 2 }]);
  });

  it("reports a refused reassignment", async () => {
    const page = renderHistory(oneGroup(), {
      api: (api) => {
        api.patch(BULK_ASSIGN, respond(400, { message: "Worker belongs to another company" }));
      },
    });
    await reassignToBob(page);
    expect(await screen.findByText("Assignment failed")).toBeInTheDocument();
    expect(screen.getByText(/Worker belongs to another company/)).toBeInTheDocument();
  });

  it("changes nothing when the group has emptied since it was listed", async () => {
    const page = renderHistory(oneGroup(() => historyPage([])));
    await reassignToBob(page);
    expect(await screen.findByText("Could not find any bales for this group.")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it.each([
    ["cannot be read", () => respond(500, { message: "boom" })],
    ["comes back in the wrong shape", () => ({ items: [historyGroup({ bales })], totalPages: 0 })],
  ])("changes nothing when the group's bales list %s", async (_, members) => {
    const page = renderHistory(oneGroup(members));
    await reassignToBob(page);
    expect(
      await screen.findByText("Could not load current group bales. Try again.", {}, { timeout: 10_000 })
    ).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });
});

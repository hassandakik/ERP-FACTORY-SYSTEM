/**
 * Stock Entry History through the real query client: per-worker bale and
 * weight totals against production targets, group drill-down, group date and
 * worker edits (exact PATCH bodies), paging and the load/empty/error states.
 * The mocked-hook cases in tests/ui/stock-entry-history-page-behavior.test.tsx
 * are not repeated here.
 */
import { defined } from "@shared/defined";
import { focusManager } from "@tanstack/react-query";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { respond } from "../pageHarness";
import {
  historyPage,
  historyRoute,
  openStockEntryHistory,
  PANTS,
  SHIRTS,
  SHIRTS_KEY,
  TODAY,
} from "./stockEntryHistoryPage";

function cells(testId: string): string[] {
  return within(screen.getByTestId(testId))
    .getAllByRole("cell")
    .map((cell) => cell.textContent ?? "");
}

function chip(label: string): string {
  return screen.getByText(label, { selector: "span" }).parentElement?.textContent ?? "";
}

async function openShirtsGroup(page: ReturnType<typeof openStockEntryHistory>) {
  await page.user.click(await screen.findByTestId("row-worker-1"));
  await page.user.click(await screen.findByTestId(`row-group-${SHIRTS_KEY}`));
}

describe("Stock Entry History", () => {
  it("expands and reassigns only the selected imported product when its IDs are missing", async () => {
    const legacy = [SHIRTS, PANTS].map((group) => ({
      ...group,
      workerId: null,
      workerName: "Historical worker",
      productId: null,
      bales: group.bales.map((bale) => ({ ...bale, workerId: null, workerName: "Historical worker" })),
    }));
    const page = openStockEntryHistory({
      api: (api) => {
        api.get("/api/factory/bales/stock-entry-history", historyRoute(legacy));
        api.patch("/api/factory/bales/bulk-assign-worker", { updated: 2 });
      },
    });
    await page.user.click(await screen.findByTestId("row-worker-unassigned"));
    await page.user.click(screen.getByText("Shirts", { exact: true }));
    await screen.findByTestId("row-bale-101");
    expect(screen.queryByTestId("row-bale-201")).toBeNull();
    const row = defined(
      screen.getByText("Shirts", { exact: true }).closest("tr"),
      "...irts', { exact: true }).closest('tr')"
    );
    await page.user.click(within(row).getByRole("button", { name: "Reassign" }));
    await page.user.click(await screen.findByRole("option", { name: "Bob" }));
    await waitFor(() =>
      expect(page.sent("PATCH", "/api/factory/bales/bulk-assign-worker")).toEqual([
        { baleIds: [101, 102], workerId: 2 },
      ])
    );
  });

  it("totals bales and weight per worker against today's targets", async () => {
    const page = openStockEntryHistory();
    await screen.findByTestId("row-worker-1");
    expect(chip("Groups")).toBe("Groups2");
    expect(chip("Bales")).toBe("Bales4");
    expect(chip("Weight")).toBe("Weight95.5kg");
    // Alice made 3 of 5; Bob has a target but no bales yet; Cara has no target.
    await waitFor(() => expect(cells("row-worker-1")).toEqual(["", "1", "Alice", "5", "-2", "3", "75.5"]));
    expect(cells("row-worker-unassigned")).toEqual(["", "—", "Unassigned", "—", "—", "1", "20"]);
    expect(cells("row-worker-2")).toEqual(["", "1", "Bob", "4", "-4", "0", "0"]);
    expect(screen.queryByTestId("row-worker-3")).toBeNull();

    const request = page.api.callsTo("GET", "/api/factory/bales/stock-entry-history")[0].query;
    expect(Object.fromEntries(request)).toEqual({
      startDate: TODAY,
      endDate: TODAY,
      lite: "1",
      limit: "100",
      page: "1",
    });
  });

  it("drills from a worker into a group and loads that group's bales", async () => {
    const page = openStockEntryHistory();
    await openShirtsGroup(page);
    expect(cells(`row-group-${SHIRTS_KEY}`).slice(2, 7)).toEqual(["Main", "Shirts(SH-1)", "3", "75.5", "25.167"]);
    expect(await screen.findByTestId("row-bale-101")).toHaveTextContent("REF-10125.5IN_STOCK—");
    const groupRequest = page.api.callsTo("GET", "/api/factory/bales/stock-entry-history").at(-1)?.query;
    expect(groupRequest?.get("scopeDate")).toBe("1");
    expect(groupRequest?.get("locationId")).toBe("11");

    await page.user.click(screen.getByTestId(`row-group-${SHIRTS_KEY}`));
    expect(screen.queryByTestId("row-bale-101")).toBeNull();
  });

  it("reuses an expanded group's details across a quick reopen and a window focus", async () => {
    const page = openStockEntryHistory();
    await openShirtsGroup(page);
    await screen.findByTestId("row-bale-101");
    const row = screen.getByTestId(`row-group-${SHIRTS_KEY}`);
    await page.user.click(row);
    await page.user.click(row);
    await screen.findByTestId("row-bale-101");
    try {
      await act(async () => {
        focusManager.setFocused(false);
        focusManager.setFocused(true);
      });
      const requests = page.api.callsTo("GET", "/api/factory/bales/stock-entry-history");
      expect(requests.filter(({ query }) => query.get("scopeDate") === "1")).toHaveLength(1);
    } finally {
      focusManager.setFocused(undefined);
    }
  });

  it("cancels pending bale details when the parent worker is closed", async () => {
    const pending = Promise.withResolvers<ReturnType<typeof historyPage>>();
    const list = historyRoute([SHIRTS]);
    const page = openStockEntryHistory({
      api: (api) =>
        api.get("/api/factory/bales/stock-entry-history", (req) =>
          req.query.has("scopeDate") ? pending.promise : list(req)
        ),
    });
    await openShirtsGroup(page);
    await screen.findByText("Loading bale details…");
    const call = page.api.fetch.mock.calls.find(([url]) => String(url).includes("scopeDate=1"));
    await page.user.click(screen.getByTestId("row-worker-1"));
    pending.resolve(historyPage([SHIRTS]));
    expect(call?.[1]?.signal?.aborted).toBe(true);
    expect(screen.queryByTestId("row-bale-101")).toBeNull();
  });

  it("mounts the worker combobox only when editing a condensed group", async () => {
    const page = openStockEntryHistory();
    await page.user.click(await screen.findByTestId("row-worker-1"));
    const row = within(screen.getByTestId(`row-group-${SHIRTS_KEY}`));
    expect(row.queryByRole("combobox", { name: "Reassign" })).toBeNull();
    await page.user.click(row.getByRole("button", { name: "Reassign" }));
    expect(await screen.findByRole("option", { name: "Bob" })).toBeInTheDocument();
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(row.getByRole("button", { name: "Reassign" })).toHaveFocus());
  });

  it("refreshes group membership before reassigning after a cached expansion", async () => {
    let currentGroup = SHIRTS;
    const page = openStockEntryHistory({
      api: (api) => {
        api.get("/api/factory/bales/stock-entry-history", (req) => historyRoute([currentGroup])(req));
        api.patch("/api/factory/bales/bulk-assign-worker", { updated: 1 });
      },
    });
    await openShirtsGroup(page);
    await screen.findByTestId("row-bale-101");
    currentGroup = { ...SHIRTS, bales: [SHIRTS.bales[1]] };
    await page.user.click(screen.getByTestId(`select-assign-worker-${SHIRTS_KEY}`));
    await page.user.click(await screen.findByRole("option", { name: "Bob" }));
    await waitFor(() =>
      expect(page.sent("PATCH", "/api/factory/bales/bulk-assign-worker")).toEqual([{ baleIds: [102], workerId: 2 }])
    );
    await waitFor(() => expect(screen.queryByTestId("row-bale-101")).toBeNull());
    expect(screen.getByTestId("row-bale-102")).toHaveTextContent("REF-102");
  });

  it("moves a whole group to another worker", async () => {
    const page = openStockEntryHistory({
      api: (api) => api.patch("/api/factory/bales/bulk-assign-worker", { updated: 2 }),
    });
    await page.user.click(await screen.findByTestId("row-worker-1"));
    await page.user.click(screen.getByTestId(`select-assign-worker-${SHIRTS_KEY}`));
    await page.user.click(await screen.findByRole("option", { name: "Bob" }));
    await waitFor(() =>
      expect(page.sent("PATCH", "/api/factory/bales/bulk-assign-worker")).toEqual([
        { baleIds: [101, 102], workerId: 2 },
      ])
    );
    expect(await screen.findAllByText("Worker updated for 2 bale(s).")).not.toHaveLength(0);
  });

  it("changes the stock entry date of every bale in a group", async () => {
    const page = openStockEntryHistory({ api: (api) => api.patch("/api/factory/bales/bulk-date", { updated: 2 }) });
    await page.user.click(await screen.findByTestId("row-worker-1"));
    const row = screen.getByTestId(`row-group-${SHIRTS_KEY}`);
    await page.user.click(within(row).getByTitle("Click to edit date"));
    const input = row.querySelector('input[type="date"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: "2026-01-02" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() =>
      expect(page.sent("PATCH", "/api/factory/bales/bulk-date")).toEqual([
        { ids: [101, 102], stockEntryDate: "2026-01-02" },
      ])
    );
    expect(await screen.findAllByText("Updated date for 2 bale(s).")).not.toHaveLength(0);
  });

  it("reports a refused detail lookup and leaves the group untouched", async () => {
    const list = historyRoute([SHIRTS]);
    const page = openStockEntryHistory({
      api: (api) =>
        api.get("/api/factory/bales/stock-entry-history", (req) =>
          req.query.has("scopeDate") ? respond(503, {}) : list(req)
        ),
    });
    await page.user.click(await screen.findByTestId("row-worker-1"));
    await page.user.click(screen.getByTestId(`select-assign-worker-${SHIRTS_KEY}`));
    await page.user.click(await screen.findByRole("option", { name: "Bob" }));
    expect(await screen.findAllByText("Could not load current group bales. Try again.")).not.toHaveLength(0);
    expect(page.writes()).toEqual([]);
  });

  it("stays quiet when the detail lookup is aborted and writes nothing", async () => {
    const list = historyRoute([SHIRTS]);
    let lookups = 0;
    const page = openStockEntryHistory({
      api: (api) =>
        api.get("/api/factory/bales/stock-entry-history", (req) => {
          if (!req.query.has("scopeDate")) return list(req);
          lookups++;
          // A company switch or page exit aborts the pending membership lookup.
          return Promise.reject(Object.assign(new Error("The operation was aborted."), { name: "AbortError" }));
        }),
    });
    const failure = "Could not load current group bales. Try again.";
    await page.user.click(await screen.findByTestId("row-worker-1"));
    // Toasts outlive a test; count only the ones this lookup could add.
    const before = screen.queryAllByText(failure).length;
    await page.user.click(screen.getByTestId(`select-assign-worker-${SHIRTS_KEY}`));
    await page.user.click(await screen.findByRole("option", { name: "Bob" }));
    await waitFor(() => expect(lookups).toBeGreaterThan(0));
    await act(() => new Promise((resolve) => setTimeout(resolve, 200)));
    expect(screen.queryAllByText(failure)).toHaveLength(before);
    expect(page.writes()).toEqual([]);
  });

  it("sends nothing when the date is unchanged, cancelled or the group has no bales", async () => {
    const page = openStockEntryHistory({
      api: (api) =>
        api.get("/api/factory/bales/stock-entry-history", ({ query }) =>
          query.get("scopeDate") === "1" ? historyPage([]) : historyPage([{ ...SHIRTS, bales: [] }])
        ),
    });
    await page.user.click(await screen.findByTestId("row-worker-1"));
    const row = screen.getByTestId(`row-group-${SHIRTS_KEY}`);
    await page.user.click(within(row).getByTitle("Click to edit date"));
    fireEvent.keyDown(row.querySelector('input[type="date"]') as HTMLInputElement, { key: "Escape" });
    await page.user.click(within(row).getByTitle("Click to edit date"));
    fireEvent.blur(row.querySelector('input[type="date"]') as HTMLInputElement);
    await page.user.click(within(row).getByTitle("Click to edit date"));
    const input = row.querySelector('input[type="date"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: "2026-01-02" } });
    fireEvent.blur(input);
    expect(await screen.findAllByText("No bales found")).not.toHaveLength(0);

    await page.user.click(screen.getByTestId(`select-assign-worker-${SHIRTS_KEY}`));
    await page.user.click(await screen.findByRole("option", { name: "Bob" }));
    expect(await screen.findAllByText("Could not find any bales for this group.")).not.toHaveLength(0);
    expect(page.writes()).toEqual([]);
  });

  it("reports a refused date change in the detailed view", async () => {
    const page = openStockEntryHistory({
      api: (api) => api.patch("/api/factory/bales/bulk-date", respond(409, { message: "Bale already dispatched" })),
    });
    await screen.findByTestId("row-worker-1");
    await page.user.click(screen.getByTestId("button-view-detailed"));
    const row = await screen.findByTestId("row-bale-201");
    expect(row.textContent).toBe(`REF-201${TODAY.split("-").reverse().join("/")}MainUnassignedPants—20IN_STOCK—`);
    await page.user.click(within(row).getByTitle("Click to edit date"));
    const input = row.querySelector('input[type="date"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: "2026-01-03" } });
    fireEvent.blur(input);
    expect(await screen.findAllByText(/Bale already dispatched/)).not.toHaveLength(0);
    expect(page.sent("PATCH", "/api/factory/bales/bulk-date")).toEqual([{ ids: [201], stockEntryDate: "2026-01-03" }]);
  });

  it("asks for unassigned bales to be left out", async () => {
    const page = openStockEntryHistory();
    await screen.findByTestId("row-worker-1");
    await page.user.click(screen.getByTestId("checkbox-include-unassigned"));
    await waitFor(() =>
      expect(
        page.api.callsTo("GET", "/api/factory/bales/stock-entry-history").at(-1)?.query.get("includeUnassigned")
      ).toBe("false")
    );
  });

  it("loads the next page of entries on request", async () => {
    const page = openStockEntryHistory({
      api: (api) =>
        api.get("/api/factory/bales/stock-entry-history", ({ query }) =>
          query.get("page") === "2"
            ? historyPage([PANTS], { page: 2, total: 2, totalBales: 4, totalWeight: 95.5 })
            : historyPage([SHIRTS], { total: 2, totalBales: 4, totalWeight: 95.5, hasNextPage: true, totalPages: 2 })
        ),
    });
    await screen.findByTestId("row-worker-1");
    expect(
      screen.getByText(
        "Worker and product subtotals show loaded groups; the totals above cover the entire filtered period."
      )
    ).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Load more entries" }));
    expect(await screen.findByTestId("row-worker-unassigned")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Load more entries" })).toBeNull();
  });

  it("says when nothing matches in either view", async () => {
    const page = openStockEntryHistory({
      api: (api) => api.get("/api/factory/bales/stock-entry-history", historyRoute([])),
    });
    // Bob still has a target for today, so the condensed list shows him with no bales.
    expect(await screen.findByTestId("row-worker-2")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-view-detailed"));
    expect(await screen.findByText("No bales found for the selected filters.")).toBeInTheDocument();
  });

  it("shows the empty message when there are no entries or targets", async () => {
    openStockEntryHistory({
      api: (api) => {
        api.get("/api/factory/bales/stock-entry-history", historyRoute([]));
        api.get("/api/factory/staff-tracking", respond(500, { message: "down" }));
      },
    });
    expect(await screen.findByText("No stock entry records found for the selected filters.")).toBeInTheDocument();
  });

  it("offers a retry when the history cannot load", async () => {
    const page = openStockEntryHistory({
      api: (api) => api.get("/api/factory/bales/stock-entry-history", respond(500, { message: "down" })),
    });
    const retry = await screen.findByRole("button", { name: "Try again" });
    page.api.get("/api/factory/bales/stock-entry-history", historyRoute([SHIRTS]));
    await page.user.click(retry);
    expect(await screen.findByTestId("row-worker-1")).toBeInTheDocument();
  });
});

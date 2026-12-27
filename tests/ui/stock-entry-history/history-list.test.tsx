/** Stock Entry History: loading, paging, filters and the detailed bale list. */
import { formatDateTime } from "@/lib/format";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { respond } from "../pageHarness";
import { BULK_ASSIGN, historyBale, historyGroup, historyPage, listQueries, renderHistory } from "./historyPage";

const card = (label: string) => screen.getByText(label, { selector: "span.font-semibold" }).parentElement;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("loading the list", () => {
  it("opens on today and reports that day to the page around it", async () => {
    const onActiveDateChange = vi.fn();
    const page = renderHistory(() => historyPage([]), { onActiveDateChange });
    expect(await screen.findByText("No stock entry records found for the selected filters.")).toBeInTheDocument();
    expect(Object.fromEntries(listQueries(page)[0].query)).toEqual({
      startDate: "2026-06-15",
      endDate: "2026-06-15",
      lite: "1",
      limit: "100",
      page: "1",
    });
    expect(onActiveDateChange).toHaveBeenLastCalledWith("2026-06-15");
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-06-01" } });
    expect(onActiveDateChange).toHaveBeenLastCalledWith(null);
  });

  it("offers a retry instead of an empty list when the read fails", async () => {
    let broken = true;
    const page = renderHistory(() => (broken ? respond(500, { message: "boom" }) : historyPage([historyGroup()])));
    const retry = await screen.findByRole("button", { name: "Try again" }, { timeout: 10_000 });
    expect(screen.queryByText("No stock entry records found for the selected filters.")).toBeNull();
    broken = false;
    await page.user.click(retry);
    expect(await screen.findByTestId("row-worker-1")).toBeInTheDocument();
  });

  it("offers the same retry in the detailed view", async () => {
    let broken = true;
    const page = renderHistory(() =>
      broken ? respond(500, { message: "boom" }) : historyPage([historyGroup({ bales: [historyBale({ id: 11 })] })])
    );
    await page.user.click(screen.getByRole("button", { name: "Detailed" }));
    const retry = await screen.findByRole("button", { name: "Try again" }, { timeout: 10_000 });
    expect(screen.queryByText("No bales found for the selected filters.")).toBeNull();
    broken = false;
    await page.user.click(retry);
    expect(await screen.findByTestId("row-bale-11")).toBeInTheDocument();
  });

  it("loads the next page on request while the cards keep the full totals", async () => {
    const page = renderHistory(({ query }) =>
      query.get("page") === "2"
        ? historyPage([historyGroup({ workerId: 2, workerName: "Bob" })], { page: 2, totalPages: 2 })
        : historyPage([historyGroup()], {
            total: 1500,
            totalBales: 3200,
            totalWeight: 80000.5,
            totalPages: 2,
            hasNextPage: true,
          })
    );
    const more = await screen.findByRole("button", { name: "Load more entries" });
    expect(card("Groups")).toHaveTextContent("1,500");
    expect(card("Bales")).toHaveTextContent("3,200");
    expect(card("Weight")).toHaveTextContent("80000.5kg");
    expect(screen.getByText(/Worker and product subtotals show loaded groups/)).toBeInTheDocument();
    await page.user.click(more);
    expect(await screen.findByTestId("row-worker-2")).toBeInTheDocument();
    expect(screen.getByTestId("row-worker-1")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Load more entries" })).toBeNull();
  });

  it("loads the next page by itself once the end of the list scrolls into view", async () => {
    let reachEnd: (() => void) | undefined;
    class Observer {
      observe = vi.fn();
      disconnect = vi.fn();
      constructor(callback: (entries: Array<{ isIntersecting: boolean }>) => void) {
        reachEnd = () => {
          callback([{ isIntersecting: false }]);
          callback([{ isIntersecting: true }]);
        };
      }
    }
    vi.stubGlobal("IntersectionObserver", Observer);
    const page = renderHistory(({ query }) =>
      query.get("page") === "2"
        ? historyPage([historyGroup({ workerId: 2, workerName: "Bob" })], { page: 2, totalPages: 2 })
        : historyPage([historyGroup()], { totalPages: 2, hasNextPage: true })
    );
    await screen.findByTestId("row-worker-1");
    await waitFor(() => expect(reachEnd).toBeDefined());
    reachEnd?.();
    expect(await screen.findByTestId("row-worker-2")).toBeInTheDocument();
    expect(listQueries(page).map((call) => call.query.get("page"))).toEqual(["1", "2"]);
  });
});

describe("filters", () => {
  it("asks the server again for the search text and without unassigned bales", async () => {
    const page = renderHistory(() => historyPage([historyGroup()]));
    await screen.findByTestId("row-worker-1");
    await page.user.type(screen.getByPlaceholderText("Search by reference number…"), " REF-9 ");
    await waitFor(() => expect(listQueries(page).at(-1)?.query.get("search")).toBe("REF-9"));
    await page.user.click(screen.getByRole("checkbox", { name: "Include Unassigned" }));
    await waitFor(() => expect(listQueries(page).at(-1)?.query.get("includeUnassigned")).toBe("false"));
  });

  it("opens the detailed list of a chosen worker, including one who has left", async () => {
    const page = renderHistory(({ query }) =>
      historyPage([
        historyGroup({
          workerId: 9,
          workerName: "Retired Rita",
          bales: query.has("lite") ? [] : [historyBale({ id: 90 })],
        }),
      ])
    );
    await screen.findByTestId("row-worker-9");
    await page.user.click(screen.getByRole("combobox", { name: "Filter stock entry by worker" }));
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "All workers",
      "Alice",
      "Bob",
      "Carol",
      "Retired Rita",
    ]);
    await page.user.click(screen.getByRole("option", { name: "Retired Rita" }));
    expect(await screen.findByTestId("row-bale-90")).toBeInTheDocument();
    const last = listQueries(page).at(-1);
    expect([last?.query.get("workerId"), last?.query.get("lite")]).toEqual(["9", null]);
  });

  it("narrows by a column value while the cards keep the unfiltered totals", async () => {
    const page = renderHistory(({ query }) => {
      if (query.get("headerField") === "product") {
        return { values: ["Jeans", "Shirts"], nextOffset: null };
      }
      if (query.get("headerFilters")) return historyPage([historyGroup()]);
      return historyPage([historyGroup(), historyGroup({ productId: 8, productName: "Jeans", articleCode: "J" })], {
        total: 40,
        totalBales: 90,
      });
    });
    await screen.findByTestId("row-worker-1");
    await page.user.click(screen.getByTestId("stock-entry-history-filter-product"));
    await page.user.click(await screen.findByRole("checkbox", { name: /Shirts/ }));
    await page.user.click(screen.getByRole("button", { name: "Apply" }));
    const note = await screen.findByTestId("stock-entry-history-filtered");
    await waitFor(() => expect(note).toHaveTextContent("Showing 1 of 40 groups."));
    expect(card("Groups")).toHaveTextContent("40");
    expect(card("Bales")).toHaveTextContent("90");
    await page.user.click(within(note).getByRole("button", { name: "Clear column filters" }));
    await waitFor(() => expect(screen.queryByTestId("stock-entry-history-filtered")).toBeNull());
  });
});

describe("detailed view", () => {
  it("lists each bale and assigns one to a worker", async () => {
    const page = renderHistory(() =>
      historyPage([
        historyGroup({
          bales: [
            historyBale({ id: 11, weightKg: "30.000" }),
            historyBale({ id: 12, workerId: null, workerName: null, stockEntryDate: "", finalizedAt: "not a date" }),
            historyBale({ id: 13, workerId: 3, workerName: "Carol", finalizedAt: "2026-06-15 09:30:00" }),
          ],
        }),
      ])
    );
    await page.user.click(await screen.findByRole("button", { name: "Detailed" }));
    const row = await screen.findByTestId("row-bale-11");
    expect(row).toHaveTextContent("REF-11");
    expect(within(row).getByText("30")).toBeInTheDocument();
    expect(within(row).getByText("15/06/2026")).toBeInTheDocument();
    const loose = screen.getByTestId("row-bale-12");
    expect(within(loose).getAllByText("—")).toHaveLength(2);
    // A server clock value without a zone is UTC.
    expect(screen.getByTestId("row-bale-13")).toHaveTextContent(formatDateTime(new Date("2026-06-15T09:30:00Z")));

    await page.user.click(screen.getByRole("button", { name: "Change assigned name for REF-13" }));
    expect(screen.getByRole("option", { name: "Carol" })).toHaveAttribute("aria-disabled", "true");
    await page.user.keyboard("{Escape}");
    const open = screen.getByRole("button", { name: "Change assigned name for REF-12" });
    expect(open).toHaveTextContent("Unassigned");
    await page.user.click(open);
    await page.user.click(screen.getByRole("option", { name: "Alice" }));
    expect(await screen.findByText("Worker updated for 1 bale(s).")).toBeInTheDocument();
    expect(page.sent("PATCH", BULK_ASSIGN)).toEqual([{ baleIds: [12], workerId: 1 }]);
  });
});

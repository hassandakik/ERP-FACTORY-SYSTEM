import { defined } from "@shared/defined";
import { act, screen, waitFor } from "@testing-library/react";
import { choose } from "../invoices/factoryTestKit";
import { BALES, DRESS_GROUP, lastQuery, openHistory, pageOf, rows } from "./balesHistoryFixtures";

describe("Bale Explorer requests", () => {
  it("keeps keyboard focus and cancels a slow search when the operator keeps typing", async () => {
    const slowSearch = Promise.withResolvers<ReturnType<typeof pageOf>>();
    const page = openHistory({
      api: (api) =>
        api.get(BALES, ({ query }) => {
          if (query.get("search") === "REF") return slowSearch.promise;
          return pageOf(query.has("search") ? [rows[1]] : rows);
        }),
    });
    await screen.findByTestId(`row-group-${DRESS_GROUP}`);
    const input = screen.getByTestId("input-bales-search");
    await page.user.type(input, "REF");
    await screen.findByRole("status", { name: "Loading bales" });
    expect(input).toHaveFocus();
    const pending = defined(
      page.api.fetch.mock.calls.find(([url]) => String(url).includes("search=REF")),
      "...> String(url).includes('search=REF'))"
    );
    try {
      await page.user.type(input, "-2");
      await waitFor(() => expect(lastQuery(page).search).toBe("REF-2"));
      expect(pending[1]?.signal?.aborted).toBe(true);
      expect(await screen.findByTestId("badge-total-bales")).toHaveTextContent("1 bales");
    } finally {
      await act(async () => slowSearch.resolve(pageOf(rows)));
    }
    expect(input).toHaveValue("REF-2");
    expect(input).toHaveFocus();
    expect(page.writes()).toEqual([]);
  });

  it("reuses a cross-date search page and requests only page one for a new filter", async () => {
    const page = openHistory({
      api: (api) => api.get(BALES, pageOf(rows, { totalPages: 2, total: 150 })),
    });
    await screen.findByTestId(`row-group-${DRESS_GROUP}`);
    await page.user.type(screen.getByTestId("input-bales-search"), "REF");
    await waitFor(() => expect(lastQuery(page).search).toBe("REF"));
    await page.user.click(await screen.findByRole("button", { name: "Load more" }));
    await screen.findByText(/Showing 1–150 of 150/);
    const initialReads = page.api.callsTo("GET", BALES).length;

    await page.user.click(screen.getByTestId("button-prev-date"));
    expect(screen.getByText(/Showing 1–150 of 150/)).toBeInTheDocument();
    expect(page.api.callsTo("GET", BALES)).toHaveLength(initialReads);
    await choose(page, screen.getByTestId("select-status-filter"), "Sold");
    await screen.findByText(/Showing 1–100 of 150/);
    expect(
      page.api
        .callsTo("GET", BALES)
        .slice(initialReads)
        .map((call) => Object.fromEntries(call.query))
    ).toEqual([{ search: "REF", status: "SOLD", lite: "1", page: "1", limit: "100" }]);
  });
});

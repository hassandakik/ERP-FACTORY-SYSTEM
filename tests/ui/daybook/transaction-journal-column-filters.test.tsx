/**
 * All Daybook header rules are evaluated by the server: picking a facet value
 * sends `headerFilters` with the list request (page 1), facet values come from
 * the same endpoint, and no amount column is offered.
 */
import React from "react";
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { renderPage } from "../pageHarness";
import TransactionJournal from "@/pages/transactionjournal/TransactionJournal";
import { JOURNAL, journalApi } from "./journalFixtures";

describe("All Daybook column filters", () => {
  beforeEach(() => {
    sessionStorage.clear();
    window.history.replaceState(null, "");
  });

  it("sends the chosen currency rule to the server before paging", async () => {
    const view = renderPage(<TransactionJournal />, {
      route: "/all-daybook",
      api: journalApi(JOURNAL, (api) =>
        api.get("/api/global/transactions", ({ query }) =>
          query.get("headerField") === "currency" ? { values: ["CFA", "USD"], nextOffset: null } : JOURNAL
        )
      ),
    });
    await within(await screen.findByRole("table")).findByText("Receipt for 102");
    expect(screen.queryByTestId("journal-column-desktop-amount")).toBeNull();

    await view.user.click(screen.getByTestId("journal-column-desktop-currency"));
    const picker = await screen.findByRole("dialog", { name: "Currency column filter" });
    await view.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await view.user.click(await within(picker).findByRole("checkbox", { name: "CFA" }));
    await view.user.click(within(picker).getByRole("button", { name: "Apply" }));

    await waitFor(() => {
      const query = defined(
        view.api.callsTo("GET", "/api/global/transactions").at(-1),
        "the latest journal request"
      ).query;
      expect(query.get("headerField")).toBeNull();
      expect(JSON.parse(defined(query.get("headerFilters"), "the headerFilters parameter"))).toMatchObject({
        filters: { currency: { mode: "include", values: ["CFA"] } },
      });
      expect(query.get("page")).toBe("1");
    });
    await view.user.click(screen.getByTestId("journal-column-filters-clear"));
    // The unfiltered first page is served again (from cache) and the rule is gone.
    await waitFor(() => expect(screen.queryByTestId("journal-column-filters-clear")).toBeNull());
    expect(view.writes()).toEqual([]);
  });
});

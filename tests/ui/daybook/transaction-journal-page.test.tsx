/**
 * All Daybook (Transaction Journal): every company's vouchers in one list, the
 * per-company debit summaries, the filters that shape the request, hidden rows
 * saved as a user preference, and the error state.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { renderPage, respond } from "../pageHarness";
import TransactionJournal from "@/pages/transactionjournal/TransactionJournal";
import { JOURNAL, journalApi, jv } from "./journalFixtures";

const open = (api: ReturnType<typeof journalApi>) => renderPage(<TransactionJournal />, { route: "/all-daybook", api });
const lastQuery = (view: ReturnType<typeof open>) =>
  Object.fromEntries(
    defined(view.api.callsTo("GET", "/api/global/transactions").at(-1), "...', '/api/global/transactions').at(-1)")
      .query
  );
const table = () => screen.getByRole("table");

describe("All Daybook (Transaction Journal)", () => {
  beforeEach(() => {
    sessionStorage.clear();
    window.history.replaceState(null, "");
  });

  it("lists every company's vouchers in their own currency and summarises debits per company", async () => {
    const view = open(journalApi(JOURNAL));
    expect(await within(await screen.findByRole("table")).findByText("Receipt for 102")).toBeInTheDocument();
    expect(within(table()).getByText("Payment for 101").closest("tr")).toHaveTextContent("USD250.00");
    expect(within(table()).getByText("Receipt for 102").closest("tr")).toHaveTextContent("CFA150,000.00");
    expect(screen.getByText("3 total")).toBeInTheDocument();

    const lshi = screen.getByRole("button", { name: "Filter transactions for GC Lshi" });
    expect(lshi).toHaveTextContent("USD Dr: 660");
    expect(lshi).toHaveTextContent("2Transactions");
    expect(screen.getByRole("button", { name: "Filter transactions for GC Kitwe" })).toHaveTextContent(
      "CFA Dr: 150,000"
    );

    expect(lastQuery(view)).toMatchObject({
      voucherType: "all",
      currency: "all",
      optional: "active",
      includeFactory: "false",
      page: "1",
      limit: "50",
    });
    expect(view.writes()).toEqual([]);
  });

  it("narrows the request by company, type and search", async () => {
    const view = open(journalApi(JOURNAL));
    await view.user.click(await screen.findByRole("button", { name: "Filter transactions for GC Kitwe" }));
    await waitFor(() => expect(lastQuery(view).companyIds).toBe("5"));
    expect(screen.getByRole("button", { name: "Filter transactions for GC Kitwe" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    await view.user.click(within(screen.getByTestId("type-chips")).getByRole("button", { name: "Receipt" }));
    await waitFor(() => expect(lastQuery(view).voucherType).toBe("Receipt"));

    await view.user.type(screen.getByRole("searchbox", { name: "Search" }), "REC-102");
    await view.user.click(screen.getByRole("button", { name: "Search" }));
    await waitFor(() =>
      expect(lastQuery(view)).toMatchObject({ search: "REC-102", companyIds: "5", voucherType: "Receipt", page: "1" })
    );
    await view.user.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getByRole("searchbox", { name: "Search" })).toHaveValue("");
    expect(screen.queryByRole("button", { name: "Clear search" })).toBeNull();
  });

  it("shows PO imports and linked offloads with their correct type and filter", async () => {
    const imported = jv(104, "Purchase", "1000", 4, { isImportedPo: true });
    const linked = jv(-2147483651, "Offload", "1000", 5, {
      entryType: "offload",
      offloadId: -3,
      containerId: 99,
    });
    const view = open(journalApi({ ...JOURNAL, vouchers: [imported, linked], total: 2 }));
    const purchase = defined(
      (await within(await screen.findByRole("table")).findByText("Purchase for 104")).closest("tr"),
      "...xt('Purchase for 104')).closest('tr')"
    );
    expect(within(purchase).getByText("Import PO")).toBeInTheDocument();
    expect(within(table()).getByText("Offload for -2147483651").closest("tr")).toHaveTextContent("Offload");
    expect(within(table()).getByTestId("button-view-offload--3")).toBeInTheDocument();
    await view.user.click(within(screen.getByTestId("type-chips")).getByRole("button", { name: "Import PO" }));
    await waitFor(() => expect(lastQuery(view).voucherType).toBe("Import PO"));
    await view.user.click(within(screen.getByTestId("type-chips")).getByRole("button", { name: "Offload" }));
    await waitFor(() => expect(lastQuery(view).voucherType).toBe("Offload"));
    expect(view.writes()).toEqual([]);
  });

  it("hides a row, saves that as a preference, and can bring it back", async () => {
    const view = open(journalApi(JOURNAL, (api) => api.put("/api/user-preferences", {})));
    const row = defined(
      (await within(await screen.findByRole("table")).findByText("Sales for 103")).closest("tr"),
      "...yText('Sales for 103')).closest('tr')"
    );
    await view.user.click(within(row).getByTitle("Hide row"));
    expect(within(table()).queryByText("Sales for 103")).toBeNull();
    await waitFor(() =>
      expect(view.sent("PUT", "/api/user-preferences")).toEqual([{ hiddenTransactionJournalVoucherIds: [103] }])
    );

    await view.user.click(screen.getByRole("button", { name: /Show hidden/ }));
    expect(within(table()).getByText("Sales for 103")).toBeInTheDocument();
    await view.user.click(screen.getByTitle("Clear all hidden rows"));
    await waitFor(() =>
      expect(view.sent("PUT", "/api/user-preferences").at(-1)).toEqual({ hiddenTransactionJournalVoucherIds: [] })
    );
  });

  it("saves several hidden rows in voucher order", async () => {
    const view = open(journalApi(JOURNAL, (api) => api.put("/api/user-preferences", {})));
    for (const text of ["Sales for 103", "Payment for 101"]) {
      const row = defined(
        (await within(await screen.findByRole("table")).findByText(text)).closest("tr"),
        "...le')).findByText(text)).closest('tr')"
      );
      await view.user.click(within(row).getByTitle("Hide row"));
    }
    await waitFor(() =>
      expect(view.sent("PUT", "/api/user-preferences").at(-1)).toEqual({
        hiddenTransactionJournalVoucherIds: [101, 103],
      })
    );
    expect(within(table()).queryByText("Payment for 101")).toBeNull();
  });

  it("warns when the hidden rows could not be saved", async () => {
    const view = open(
      journalApi(JOURNAL, (api) => api.put("/api/user-preferences", respond(500, { message: "nope" })))
    );
    const row = defined(
      (await within(await screen.findByRole("table")).findByText("Sales for 103")).closest("tr"),
      "...yText('Sales for 103')).closest('tr')"
    );
    await view.user.click(within(row).getByTitle("Hide row"));
    expect(await screen.findAllByText("Could not save hidden rows")).not.toHaveLength(0);
  });

  it("masks amounts on request", async () => {
    const view = open(journalApi(JOURNAL));
    await within(await screen.findByRole("table")).findByText("Payment for 101");
    await view.user.click(screen.getByRole("button", { name: "Hide amounts" }));
    expect(within(table()).queryByText("250.00")).toBeNull();
    expect(screen.getByRole("button", { name: "Amounts hidden" })).toBeInTheDocument();
  });

  it("explains a load failure and retries", async () => {
    let calls = 0;
    const view = open(journalApi(() => (calls++ === 0 ? respond(500, {}) : JOURNAL)));
    const error = await screen.findByTestId("journal-error");
    expect(error).toHaveTextContent("Could not load All Daybook");
    expect(error).toHaveTextContent("Failed to load transactions");
    await view.user.click(within(error).getByRole("button", { name: "Try again" }));
    expect(await within(await screen.findByRole("table")).findByText("Payment for 101")).toBeInTheDocument();
  });
});

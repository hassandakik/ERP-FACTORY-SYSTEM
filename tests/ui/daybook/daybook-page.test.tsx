/**
 * Daybook page: the day's vouchers in detailed and condensed layouts, the
 * loading/empty/error states, and the read-only view for View Only users.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, within } from "@testing-library/react";
import { renderPage, respond } from "../pageHarness";
import Daybook from "@/pages/daybook/Daybook";
import { ADMIN, DAY, DAY_LABEL, daybookApi, entry, page, voucher } from "./daybookFixtures";

const ROWS = [voucher(1, "Payment", "120.50"), voucher(2, "Payment", "79.50"), voucher(3, "Journal", "300.00")];

const open = (api: ReturnType<typeof daybookApi>, role = "Admin") =>
  renderPage(<Daybook user={ADMIN} />, { route: "/daybook", role, api });

describe("Daybook page", () => {
  // The chosen layout (detailed/condensed) is remembered for the tab.
  beforeEach(() => {
    sessionStorage.clear();
    window.history.replaceState(null, "");
  });

  it("lists today's vouchers with the day total and asks for exactly today's first page", async () => {
    const view = open(daybookApi(page(ROWS)));
    expect(await screen.findAllByText("Payment desc 1")).not.toHaveLength(0);
    expect(screen.getAllByText("$ 120.50").length).toBeGreaterThan(0);
    expect(screen.getAllByText("(3 entries)")).toHaveLength(1);
    expect(screen.getAllByText("$ 500").length).toBeGreaterThan(0);
    expect(screen.getByText("Matching vouchers").parentElement).toHaveTextContent("3");
    const query = view.api.callsTo("GET", "/api/daybook")[0].query;
    expect(Object.fromEntries(query)).toMatchObject({
      profile: "page",
      page: "1",
      pageSize: "100",
      startDate: DAY,
      endDate: DAY,
      sort: "desc",
    });
    expect(screen.getByRole("button", { name: /Add Voucher/ })).toBeInTheDocument();
  });

  it("lists Properties vouchers without loading account directories", async () => {
    const view = renderPage(<Daybook user={ADMIN} />, {
      route: "/properties/daybook",
      company: { companyType: "properties" },
      api: daybookApi(page(ROWS)),
    });
    await screen.findAllByText("Payment desc 1");
    for (const path of ["/api/ledger-accounts", "/api/bank-accounts", "/api/employees"]) {
      expect(view.api.callsTo("GET", path)).toEqual([]);
    }
  });

  it("says so when the period has no transactions", async () => {
    open(daybookApi(page([])));
    expect(await screen.findByText("No transactions found for the selected period and filters.")).toBeInTheDocument();
  });

  it("shows a load failure with a working Retry", async () => {
    let calls = 0;
    const view = open(
      daybookApi(() => (calls++ === 0 ? respond(500, { message: "Ledger store offline" }) : page(ROWS)))
    );
    expect(await screen.findByText("Ledger store offline")).toBeInTheDocument();
    const retry = await screen.findByRole("button", { name: "Try again" });
    await view.user.click(retry);
    expect(await screen.findAllByText("Journal desc 3")).not.toHaveLength(0);
  });

  it("condenses the day by voucher type with counts and totals, and opens a voucher from there", async () => {
    const view = open(
      daybookApi(page(ROWS), (api) =>
        api.get("/api/vouchers/:id/view-entries", {
          entries: [entry(11, "Office Rent", "79.50", "0"), entry(12, "Cash Till", "0", "79.50")],
        })
      )
    );
    await screen.findAllByText("Payment desc 1");
    await view.user.click(screen.getByRole("button", { name: /Condensed/ }));
    const table = await screen.findByRole("region", { name: "Condensed daybook" });
    const dateRow = defined(
      within(table).getByText(DAY_LABEL).closest("tr"),
      "...e).getByText(DAY_LABEL).closest('tr')"
    );
    expect(dateRow).toHaveTextContent("3");
    expect(dateRow).toHaveTextContent("$ 500");

    await view.user.click(dateRow);
    const paymentRow = defined(
      within(table).getByText("Payment").closest("tr"),
      "...e).getByText('Payment').closest('tr')"
    );
    expect(paymentRow).toHaveTextContent("2");
    expect(paymentRow).toHaveTextContent("$ 200");
    expect(within(table).getByText("Journal").closest("tr")).toHaveTextContent("$ 300");
    expect(within(table).queryByText("Payment desc 2")).toBeNull();

    await view.user.click(paymentRow);
    const rent = defined(
      within(table).getByText("Payment desc 2").closest("tr"),
      "...yText('Payment desc 2').closest('tr')"
    );
    expect(rent).toHaveTextContent("$ 79.50");
    await view.user.click(within(rent).getByTitle("View"));
    const dialog = await screen.findByRole("dialog", { name: "Voucher Details" });
    expect(within(dialog).getByText(`PAY-2 — ${DAY_LABEL}`)).toBeInTheDocument();
    expect(view.writes()).toEqual([]);
  });

  it("hides adding and editing from View Only users", async () => {
    open(
      daybookApi(page(ROWS), (api) =>
        api.get("/api/vouchers/:id/view-entries", {
          entries: [entry(31, "Payroll Clearing", "300.00", "0"), entry(32, "Wages Payable", "0", "300.00")],
        })
      ),
      "View Only"
    );
    await screen.findAllByText("Journal desc 3");
    expect(screen.queryByRole("button", { name: /Add Voucher/ })).toBeNull();
    const view = screen.getAllByTitle("View detail");
    view[view.length - 1].click();
    const dialog = await screen.findByRole("dialog", { name: "Voucher Details" });
    await within(dialog).findByText("Payroll Clearing");
    expect(within(dialog).queryByRole("button", { name: "Edit" })).toBeNull();
  });
});

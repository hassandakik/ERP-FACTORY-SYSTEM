/**
 * Opening the POS daybook from a link to one sale, refusing an unusual answer,
 * making a sale optional when the server says no, and sales rung up in kwacha.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../pageHarness";
import { daybookVoucher, openDaybook, saleDetails } from "./posDaybookFixtures";

const listCalls = (page: ReturnType<typeof openDaybook>) =>
  page.api.callsTo("GET", "/api/vouchers").map((call) => Object.fromEntries(call.query));

describe("POS daybook links", () => {
  afterEach(() => window.history.replaceState({}, "", "/"));

  it("opens the linked sale on its own day and tidies the address", async () => {
    window.history.replaceState({}, "", "/pos-daybook?date=2026-11-20&voucherId=102");
    const page = openDaybook();
    expect(await screen.findByRole("dialog", { name: "POS Sale Details - SV-102" })).toBeInTheDocument();
    expect(listCalls(page)[0]).toMatchObject({ startDate: "2026-11-20", endDate: "2026-11-20" });
    expect(window.location.search).toBe("?date=2026-11-20");
  });

  it("shows today's list for a link with an unreadable date and an unknown sale", async () => {
    window.history.replaceState({}, "", "/pos-daybook?date=someday&voucherId=999");
    const page = openDaybook();
    expect(await screen.findByRole("button", { name: "View SV-101" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(listCalls(page)[0]).toMatchObject({ startDate: "2026-06-15", endDate: "2026-06-15" });
  });
});

describe("POS daybook sale changes", () => {
  it("keeps the sale posted when it may not become optional", async () => {
    const page = openDaybook({
      api: (api) => api.patch("/api/vouchers/:id/optional", respond(409, { message: "Period is closed" })),
    });
    await page.user.click(await screen.findByRole("button", { name: "View SV-101" }));
    const sale = await screen.findByRole("dialog", { name: "POS Sale Details - SV-101" });
    await within(sale).findByText("Rice 25kg");
    await page.user.click(within(sale).getByTestId("pos-daybook-make-optional"));
    const confirm = await screen.findByRole("alertdialog");
    await page.user.click(within(confirm).getByRole("button", { name: "Make POS Optional" }));
    await waitFor(() => expect(page.writes()).toHaveLength(1));
    // The toast's text is also announced to screen readers for a moment.
    expect(await screen.findAllByText("Period is closed")).not.toHaveLength(0);
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });

  it("shows a kwacha sale in the kwacha it was charged in", async () => {
    const local = { currency: "ZMW", exchangeRate: "20", nativeZmwTotal: "2000.00" };
    const page = openDaybook({
      currency: { display: "ZMW", selected: "ZMW", rate: 25 },
      api: (api) => {
        api.get("/api/vouchers", [daybookVoucher(local)]);
        api.get("/api/vouchers/:id", saleDetails({ ...local }));
      },
    });
    await page.user.click(await screen.findByRole("button", { name: "View SV-101" }));
    const sale = await screen.findByRole("dialog", { name: "POS Sale Details - SV-101" });
    // 2 × 30 USD at the sale's own rate of 20, not today's 25.
    const rice = (await within(sale).findByText("Rice 25kg")).closest("tr");
    expect(rice).toHaveTextContent(/600/);
    expect(rice).toHaveTextContent(/1,200/);
  });
});

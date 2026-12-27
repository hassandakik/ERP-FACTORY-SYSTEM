/**
 * The shipping board only offers export and column filters once the server
 * confirms it sent the whole active list; otherwise it says so and can retry.
 */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../../pageHarness";
import { ACTIVE_ROWS, LIST, openShipping } from "./shippingFixtures";

const COMPLETE = { "X-Total-Count": String(ACTIVE_ROWS.length), "X-Page-Size": "500", "X-Page": "1" };
const activeReads = (page: ReturnType<typeof openShipping>) =>
  page.api.callsTo("GET", LIST).filter((call) => call.query.get("isDone") === "false");

describe("Shipping board: complete active list", () => {
  it("offers export and column filters once the whole active list is confirmed", async () => {
    openShipping({
      api: (api) =>
        api.get(LIST, ({ query }) => (query.get("isDone") === "true" ? [] : respond(200, ACTIVE_ROWS, COMPLETE))),
    });
    await screen.findByTestId("row-record-1");
    expect(await screen.findByTestId("button-export-shipping")).toBeInTheDocument();
    expect(screen.getByRole("toolbar", { name: "Shipping column filters" })).toBeInTheDocument();
    expect(screen.queryByText(/The full active shipping list could not be confirmed/)).toBeNull();
  });

  it("narrows the confirmed list with a column filter", async () => {
    const page = openShipping({
      api: (api) =>
        api.get(LIST, ({ query }) => (query.get("isDone") === "true" ? [] : respond(200, ACTIVE_ROWS, COMPLETE))),
    });
    await page.user.click(await screen.findByTestId("shipping-active-desktop-invoiceNumber"));
    const dialog = await screen.findByRole("dialog", { name: "Invoice # column filter" });
    await page.user.click(within(dialog).getByRole("button", { name: "Deselect all" }));
    await page.user.click(await within(dialog).findByRole("checkbox", { name: "INV-102" }));
    await page.user.click(within(dialog).getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(screen.queryAllByTestId(/^row-record-/)).toHaveLength(1));
    expect(within(screen.getByTestId(/^row-record-/)).getByText("INV-102")).toBeInTheDocument();
  });

  it("explains an unconfirmed active list and retries it", async () => {
    const page = openShipping();
    await screen.findByTestId("row-record-1");
    expect(await screen.findByText(/The full active shipping list could not be confirmed/)).toBeInTheDocument();
    expect(screen.queryByTestId("button-export-shipping")).toBeNull();
    const before = activeReads(page).length;
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    // Each read of an unconfirmed list re-reads once before giving up, so Retry makes two requests.
    await waitFor(() => expect(activeReads(page).length).toBe(before + 2));
  });
});

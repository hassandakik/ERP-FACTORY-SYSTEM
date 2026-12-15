/**
 * The phone layout of the stock transfer form: each line is a card with its own
 * source and item pickers, quantity, rate and amount, and Add Row below.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import type { RenderedPage } from "../pageHarness";
import { BRANCH, MAIN, OIL, RICE, WAREHOUSE, chooseDestination, openTransferForm } from "./stockTransferPage";

/** Card for line `row` (1-based label "#1"). */
function card(row: number): HTMLElement {
  return defined(screen.getByText(`#${row + 1}`).parentElement, "getByText(`#${row + 1}`).parentElement")
    .parentElement as HTMLElement;
}

async function pickMobile(
  page: RenderedPage,
  row: number,
  field: "source" | "item-name",
  typed: string,
  option: RegExp
) {
  const input = screen.getByTestId(`input-${field}-mobile-${row}`);
  await page.user.click(input);
  if (typed) await page.user.type(input, typed);
  const choice = await within(card(row)).findByRole("button", { name: option });
  await page.user.pointer({ keys: "[MouseLeft>]", target: choice });
  await page.user.pointer({ keys: "[/MouseLeft]", target: choice });
  // The card shows the chosen value once the field is left.
  await page.user.click(screen.getByTestId("input-transfer-notes"));
}

describe("Stock transfer on a phone", () => {
  it("fills a line from the card pickers and shows its amount and the total", async () => {
    const page = openTransferForm();
    await screen.findByTestId("input-source-mobile-0");
    await pickMobile(page, 0, "source", "ware", /^Warehouse$/);
    await waitFor(() => expect(screen.getByTestId("input-source-mobile-0")).toHaveValue(WAREHOUSE.name));

    await pickMobile(page, 0, "item-name", "ric", /Rice 25kg/);
    await waitFor(() => expect(screen.getByTestId("input-item-name-mobile-0")).toHaveValue(RICE.name));
    expect(screen.getByTestId("input-transfer-rate-mobile-0")).toHaveValue(12.5);

    const qty = screen.getByTestId("input-transfer-quantity-mobile-0");
    await page.user.click(qty);
    await page.user.type(qty, "3");
    await page.user.tab();
    expect(within(card(0)).getByText("Amount").nextElementSibling).toHaveTextContent("$ 37.5");

    await page.user.click(screen.getByRole("button", { name: "Add Row" }));
    await pickMobile(page, 1, "source", "main", /^Main Store$/);
    await pickMobile(page, 1, "item-name", "", /Rice 25kg/);
    const rate = screen.getByTestId("input-transfer-rate-mobile-1");
    await page.user.tripleClick(rate);
    await page.user.keyboard("10");
    await page.user.type(screen.getByTestId("input-transfer-quantity-mobile-1"), "2");
    expect(screen.getByText(/^Total:/)).toHaveTextContent("Total: $ 57.5");
    expect(page.writes()).toEqual([]);
  });

  it("shows each suggestion's stock at the source", async () => {
    const page = openTransferForm();
    await pickMobile(page, 0, "source", "ware", /^Warehouse$/);
    await page.user.click(screen.getByTestId("input-item-name-mobile-0"));
    const oil = await within(card(0)).findByRole("button", { name: /Oil 5L/ });
    expect(oil).toHaveTextContent("Oil 5LQty: 6");
  });

  it("clearing the item text clears the line's item", async () => {
    const page = openTransferForm();
    await pickMobile(page, 0, "source", "ware", /^Warehouse$/);
    await pickMobile(page, 0, "item-name", "oil", /Oil 5L/);
    await waitFor(() => expect(screen.getByTestId("input-item-name-mobile-0")).toHaveValue(OIL.name));
    const item = screen.getByTestId("input-item-name-mobile-0");
    await page.user.click(item);
    await page.user.clear(item);
    await page.user.click(screen.getByTestId("input-transfer-notes"));
    await waitFor(() => expect(screen.getByTestId("input-item-name-mobile-0")).toHaveValue(""));
    expect(screen.getByTestId("transfer-actions")).toHaveTextContent("0 items");
  });

  it("removes a card", async () => {
    const page = openTransferForm();
    await screen.findByTestId("input-source-mobile-0");
    await page.user.click(screen.getByRole("button", { name: "Add Row" }));
    await pickMobile(page, 1, "source", "bra", /^Branch Shop$/);
    await page.user.click(within(card(0)).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(screen.queryByTestId("input-source-mobile-1")).toBeNull());
    expect(screen.getByTestId("input-source-mobile-0")).toHaveValue(BRANCH.name);
  });

  it("edits the saved quantity by +N on the card in edit mode", async () => {
    const page = openTransferForm(
      { voucherIdToEdit: 90 },
      {
        api: (api) => {
          api.get("/api/vouchers/90", { id: 90, voucherDate: "2026-08-01", optional: false });
          api.get("/api/stock-transfers", [
            {
              id: 9,
              destinationLocationId: BRANCH.id,
              notes: "",
              items: [{ stockItemId: RICE.id, sourceLocationId: MAIN.id, quantity: "5", rate: "10" }],
            },
          ]);
        },
      }
    );
    await waitFor(() => expect(screen.getByTestId("input-item-name-mobile-0")).toHaveValue(RICE.name));
    const qty = screen.getByTestId("input-transfer-quantity-mobile-0");
    await page.user.click(qty);
    await page.user.clear(qty);
    await page.user.type(qty, "+4");
    await page.user.tab();
    await waitFor(() => expect(qty).toHaveValue("9"));
    await chooseDestination(page, WAREHOUSE.name);
    expect(screen.getByText(/^Total:/)).toHaveTextContent("Total: $ 90");
  });
});

/** Bale Stock Entry on a phone: each scanned product is a card with its own quantity, weight, worker and logo. */
import { screen, waitFor, within } from "@testing-library/react";
import { choose } from "../invoices/factoryTestKit";
import { phoneViewport } from "../../phoneViewport";
import { openStockEntry, scanProduct } from "./stockEntryFixtures";

const layout = phoneViewport();

describe("Bale stock entry on a phone", () => {
  it("changes quantity, weight and worker on the card, then removes it", async () => {
    layout.phone = true;
    const page = openStockEntry();
    expect(await screen.findByText(/No items added yet/)).toBeInTheDocument();
    await scanProduct(page, "HMD-101");
    const card = within(await screen.findByTestId("card-cart-1"));
    expect(card.getByText("Dresses")).toBeInTheDocument();
    await page.user.click(card.getByRole("button", { name: "Increase quantity for LADY DRESS" }));
    await page.user.click(card.getByRole("button", { name: "Increase quantity for LADY DRESS" }));
    await page.user.click(card.getByRole("button", { name: "Decrease quantity for LADY DRESS" }));
    expect(card.getByTestId("input-qty-1-mobile")).toHaveValue("2");
    await page.user.type(card.getByTestId("input-qty-1-mobile"), "0");
    expect(card.getByTestId("input-qty-1-mobile")).toHaveValue("20");
    await page.user.clear(card.getByTestId("input-weight-1-mobile"));
    await page.user.type(card.getByTestId("input-weight-1-mobile"), "40.5");
    expect(screen.getByTestId("text-total-kg")).toHaveTextContent("810.0");
    await choose(page, card.getByTestId("select-worker-1-mobile"), "Ali Presser");
    expect(card.getByTestId("select-worker-1-mobile")).toHaveTextContent("Ali Presser");
    await choose(page, card.getByTestId("select-worker-1-mobile"), "Unassigned");
    await page.user.click(card.getByTestId("button-remove-item-1-mobile"));
    await waitFor(() => expect(screen.queryByTestId("card-cart-1")).not.toBeInTheDocument());
  });
});

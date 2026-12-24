/** Changing one retail cart line's price: percent, new unit price, limits and undo. */
import { screen, waitFor, within } from "@testing-library/react";
import { addToSale, openPos } from "./retailPosPage";

async function openAdjust(page: ReturnType<typeof openPos>) {
  await page.user.click(screen.getByRole("button", { name: "Line discount or price override" }));
  return screen.findByRole("dialog", { name: "Line discount / price override" });
}

const apply = (dialog: HTMLElement) => within(dialog).getByTestId("retail-line-adjust-apply");

describe("Retail POS line price", () => {
  it("checks a percent discount, reopens with it, and takes it off again", async () => {
    const page = openPos();
    await addToSale(page, /Add Linen Shirt/, 2);
    let dialog = await openAdjust(page);
    await page.user.click(within(dialog).getByRole("button", { name: "Discount %" }));
    const percent = within(dialog).getByRole("textbox", { name: "Discount percent" });
    await page.user.type(percent, "120");
    await page.user.type(within(dialog).getByTestId("retail-line-adjust-reason"), "Damaged box");
    expect(apply(dialog)).toBeDisabled();
    await page.user.clear(percent);
    await page.user.type(percent, "10");
    await page.user.click(apply(dialog));
    await waitFor(() => expect(screen.getByTestId("cart-total")).toHaveTextContent("45.00"));

    dialog = await openAdjust(page);
    expect(within(dialog).getByRole("textbox", { name: "Discount percent" })).toHaveValue("10");
    expect(within(dialog).getByTestId("retail-line-adjust-reason")).toHaveValue("Damaged box");
    await page.user.click(within(dialog).getByRole("button", { name: "No discount" }));
    await page.user.click(apply(dialog));
    await waitFor(() => expect(screen.getByTestId("cart-total")).toHaveTextContent("50.00"));
  });

  it("refuses a discount above the price and a free override, then sets a new unit price", async () => {
    const page = openPos();
    await addToSale(page, /Add Linen Shirt/, 2);
    const dialog = await openAdjust(page);
    await page.user.type(await switchTo(page, dialog, "Discount per unit", "Discount per unit"), "26");
    await page.user.type(within(dialog).getByTestId("retail-line-adjust-reason"), "Display piece");
    expect(apply(dialog)).toBeDisabled();
    const price = await switchTo(page, dialog, "Price override", "New unit price");
    await page.user.clear(price);
    await page.user.type(price, "0");
    expect(apply(dialog)).toBeDisabled();
    await page.user.clear(price);
    await page.user.type(price, "24");
    await page.user.click(apply(dialog));
    await waitFor(() => expect(screen.getByTestId("cart-total")).toHaveTextContent("48.00"));
    const again = await openAdjust(page);
    expect(within(again).getByRole("textbox", { name: "New unit price" })).toHaveValue("24");
    await page.user.click(within(again).getByRole("button", { name: "Cancel" }));
    expect(screen.getByTestId("cart-total")).toHaveTextContent("48.00");
  });
});

async function switchTo(page: ReturnType<typeof openPos>, dialog: HTMLElement, mode: string, field: string) {
  await page.user.click(within(dialog).getByRole("button", { name: mode }));
  return within(dialog).getByRole("textbox", { name: field });
}

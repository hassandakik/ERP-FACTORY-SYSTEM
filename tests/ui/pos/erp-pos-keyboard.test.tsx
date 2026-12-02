/**
 * Keyboard entry on the ERP POS sale grid (usePosKeyboardNavigation): a cashier
 * picks items, moves between quantity and rate and opens new lines without the
 * mouse, and an unknown item name is refused.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { openErpPos } from "./erpPosPage";

const cell = (role: "combobox" | "spinbutton", name: string) => screen.getByRole(role, { name });

describe("ERP POS keyboard entry", () => {
  it("moves the highlight with the arrow keys and picks with Enter", async () => {
    const page = openErpPos();
    const item = await screen.findByRole("combobox", { name: "Item, line 1" });
    await page.user.click(item);
    await page.user.type(item, "kg");
    const list = await screen.findByRole("listbox", { name: "Matching inventory items" });
    expect(list).toBeInTheDocument();
    await page.user.keyboard("{ArrowDown}");
    expect(item.getAttribute("aria-activedescendant")).toMatch(/-item-1$/);
    await page.user.keyboard("{ArrowUp}{ArrowDown}{Enter}");
    expect(item).toHaveValue("Sugar 50kg");
  });

  it("walks quantity → rate → a new line with Enter", async () => {
    const page = openErpPos();
    const item = await screen.findByRole("combobox", { name: "Item, line 1" });
    await page.user.click(item);
    await page.user.type(item, "Rice{Enter}");
    await waitFor(() => expect(cell("spinbutton", "Qty, line 1")).toHaveFocus());
    await page.user.keyboard("4{Enter}");
    expect(cell("spinbutton", "Rate, line 1")).toHaveFocus();
    await page.user.keyboard("{Enter}");
    await waitFor(() => expect(cell("combobox", "Item, line 2")).toHaveFocus());
    expect(cell("spinbutton", "Qty, line 1")).toHaveValue(4);
  });

  it("steps back with ArrowLeft and with Backspace in an empty cell", async () => {
    const page = openErpPos();
    const item = await screen.findByRole("combobox", { name: "Item, line 1" });
    await page.user.click(item);
    await page.user.type(item, "Rice{Enter}");
    await waitFor(() => expect(cell("spinbutton", "Qty, line 1")).toHaveFocus());
    await page.user.keyboard("{ArrowRight}");
    expect(cell("spinbutton", "Rate, line 1")).toHaveFocus();
    await page.user.keyboard("{ArrowLeft}");
    expect(cell("spinbutton", "Qty, line 1")).toHaveFocus();
    await page.user.clear(cell("spinbutton", "Qty, line 1"));
    await page.user.keyboard("{Backspace}");
    expect(item).toHaveFocus();
  });

  it("refuses to leave an item name that matches nothing in stock", async () => {
    const page = openErpPos();
    const item = await screen.findByRole("combobox", { name: "Item, line 1" });
    await page.user.click(item);
    await page.user.type(item, "Flour");
    await page.user.keyboard("{Tab}");
    expect(await screen.findByText("Please select an item from the list.")).toBeInTheDocument();
    expect(item).toHaveFocus();
    expect(item).toHaveValue("Flour");
  });
});

describe("ERP POS product picker", () => {
  it("filters the shop's stock and adds a clicked product to the sale", async () => {
    const page = openErpPos();
    const search = await screen.findByTestId("input-product-search");
    const list = screen.getByRole("listbox", { name: "Matching inventory items" });
    await waitFor(() => expect(within(list).getAllByRole("option")).toHaveLength(2));
    expect(within(list).getByRole("option", { name: /Rice 25kg/ })).toHaveTextContent("40");

    await page.user.type(search, "sug");
    expect(within(list).getAllByRole("option")).toHaveLength(1);
    await page.user.click(within(list).getByRole("option", { name: /Sugar 50kg/ }));
    expect(cell("combobox", "Item, line 1")).toHaveValue("Sugar 50kg");

    await page.user.type(search, "x{Escape}");
    expect(search).toHaveValue("");
  });
});

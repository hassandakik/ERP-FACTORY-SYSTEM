/**
 * Keyboard entry on the ERP POS sale grid (usePosKeyboardNavigation): a cashier
 * picks items, moves between quantity and rate and opens new lines without the
 * mouse, and an unknown item name is refused.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { inventoryRow, openErpPos, RICE } from "./erpPosPage";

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

  it("Tab picks the highlighted match, then walks to quantity and rate", async () => {
    const page = openErpPos();
    const item = await screen.findByRole("combobox", { name: "Item, line 1" });
    await page.user.type(item, "sug");
    await page.user.keyboard("{Tab}");
    expect(item).toHaveValue("Sugar 50kg");
    await waitFor(() => expect(cell("spinbutton", "Qty, line 1")).toHaveFocus());
    await page.user.keyboard("2{Tab}");
    expect(cell("spinbutton", "Rate, line 1")).toHaveFocus();
  });

  it("moves between lines with the arrows and reuses the next line on Enter", async () => {
    const page = openErpPos();
    const item = await screen.findByRole("combobox", { name: "Item, line 1" });
    await page.user.type(item, "Rice{Enter}");
    await waitFor(() => expect(cell("spinbutton", "Qty, line 1")).toHaveFocus());
    await page.user.keyboard("4{Enter}{Enter}");
    await waitFor(() => expect(cell("combobox", "Item, line 2")).toHaveFocus());
    await page.user.click(cell("spinbutton", "Rate, line 1"));
    await page.user.keyboard("{ArrowDown}");
    expect(cell("spinbutton", "Rate, line 2")).toHaveFocus();
    await page.user.keyboard("{ArrowUp}{ArrowUp}");
    expect(cell("spinbutton", "Rate, line 1")).toHaveFocus();
    await page.user.keyboard("{Enter}");
    expect(cell("combobox", "Item, line 2")).toHaveFocus();
    expect(screen.queryByRole("combobox", { name: "Item, line 3" })).toBeNull();
  });

  it("opens the product search from a half-typed name with ArrowRight", async () => {
    const page = openErpPos();
    const item = await screen.findByRole("combobox", { name: "Item, line 1" });
    await page.user.type(item, "ri");
    await page.user.keyboard("{ArrowLeft}");
    expect(item).toHaveFocus();
    await page.user.keyboard("{ArrowRight}");
    await waitFor(() => expect(screen.getByTestId("input-product-search")).toHaveFocus());
  });

  it("keeps the cursor on a name that matches nothing instead of adding a line", async () => {
    const page = openErpPos();
    const item = await screen.findByRole("combobox", { name: "Item, line 1" });
    await page.user.type(item, "Flour{ArrowDown}{ArrowUp}{Enter}");
    expect(item).toHaveFocus();
    expect(screen.queryByRole("combobox", { name: "Item, line 2" })).toBeNull();
  });
});

describe("ERP POS product picker", () => {
  it("steps through the products with the arrows and adds one with Enter", async () => {
    const page = openErpPos();
    const search = await screen.findByTestId("input-product-search");
    const list = screen.getByRole("listbox", { name: "Matching inventory items" });
    await waitFor(() => expect(within(list).getAllByRole("option")).toHaveLength(2));
    await page.user.click(search);
    await page.user.keyboard("{ArrowDown}{ArrowDown}{ArrowUp}");
    const chosen = within(list).getByRole("option", { selected: true });
    expect(search).toHaveAttribute("aria-activedescendant", chosen.id);
    await page.user.hover(within(list).getByRole("option", { name: /Sugar 50kg/ }));
    expect(within(list).getByRole("option", { selected: true })).toHaveTextContent("Sugar 50kg");
    await page.user.keyboard("{Enter}");
    expect(cell("combobox", "Item, line 1")).toHaveValue("Sugar 50kg");
    await page.user.type(search, "ric");
    await page.user.click(screen.getByRole("button", { name: "Clear search" }));
    expect(search).toHaveValue("");
  });

  it("warns that a sold-out product cannot be added", async () => {
    const page = openErpPos({
      api: (api) => api.get("/api/locations/:id/inventory", [RICE, inventoryRow(3, "Beans 10kg", "0", "12")]),
    });
    await page.user.type(await screen.findByTestId("input-product-search"), "beans{Enter}");
    const alert = await screen.findByRole("alertdialog", { name: "Out of Stock" });
    expect(alert).toHaveTextContent("Beans 10kg");
    await page.user.click(within(alert).getByTestId("button-close-alert"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(cell("combobox", "Item, line 1")).toHaveValue("");
  });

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

/**
 * Keyboard entry in the adjustment spreadsheet, and the phone card rows that
 * show the same lines with their signed amounts.
 */
import { screen, waitFor } from "@testing-library/react";
import { COTTON, DENIM, WOOL, chooseLocation, openAdjustmentForm, pickItem } from "./stockAdjustmentPage";

describe("Stock adjustment keyboard entry", () => {
  it("walks type → item → quantity → rate and opens a new line on Enter", async () => {
    const page = openAdjustmentForm();
    await chooseLocation(page, "Warehouse");
    await page.user.click(screen.getByTestId("input-adjustment-type-0"));
    await page.user.keyboard("P");
    expect(screen.getByTestId("input-adjustment-type-0")).toHaveValue("Produce");
    await page.user.keyboard("C");
    expect(screen.getByTestId("input-adjustment-type-0")).toHaveValue("Consume");

    await page.user.keyboard("{Tab}");
    expect(screen.getByTestId("input-adjustment-item-0")).toHaveFocus();
    // Arrow keys move through the suggestions (sorted by name) before Enter picks one.
    await page.user.keyboard("{ArrowDown}{ArrowDown}{ArrowUp}{Enter}");
    await waitFor(() => expect(screen.getByTestId("input-adjustment-qty-0")).toHaveFocus());
    await waitFor(() => expect(screen.getByTestId("input-adjustment-item-0")).toHaveValue("Denim Roll"));

    await page.user.keyboard("2{Enter}");
    expect(screen.getByTestId("input-adjustment-rate-0")).toHaveFocus();
    await page.user.keyboard("{Enter}");
    expect(await screen.findByTestId("input-adjustment-type-1")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("input-adjustment-type-1")).toHaveFocus());
    expect(screen.getByTestId("text-adjustment-total")).toHaveTextContent("$ 60");
  });

  it("moves between rows with the arrow keys in each column", async () => {
    const page = openAdjustmentForm();
    await chooseLocation(page, "Warehouse");
    await page.user.click(screen.getByTestId("button-add-adjustment-row"));

    await page.user.click(screen.getByTestId("input-adjustment-type-0"));
    await page.user.keyboard("{ArrowDown}");
    expect(screen.getByTestId("input-adjustment-type-1")).toHaveFocus();
    await page.user.keyboard("{ArrowUp}");
    expect(screen.getByTestId("input-adjustment-type-0")).toHaveFocus();

    await page.user.click(screen.getByTestId("input-adjustment-qty-0"));
    await page.user.keyboard("{ArrowDown}");
    expect(screen.getByTestId("input-adjustment-qty-1")).toHaveFocus();
    await page.user.keyboard("{ArrowUp}");
    expect(screen.getByTestId("input-adjustment-qty-0")).toHaveFocus();
    await page.user.keyboard("{Tab}");
    expect(screen.getByTestId("input-adjustment-rate-0")).toHaveFocus();
    await page.user.keyboard("{ArrowDown}");
    expect(screen.getByTestId("input-adjustment-rate-1")).toHaveFocus();
    await page.user.keyboard("{ArrowUp}");
    expect(screen.getByTestId("input-adjustment-rate-0")).toHaveFocus();
    await page.user.keyboard("{Enter}");
    expect(screen.getByTestId("input-adjustment-type-1")).toHaveFocus();
  });

  it("leaves the item cell with Tab and closes the search with its close button", async () => {
    const page = openAdjustmentForm();
    await chooseLocation(page, "Warehouse");
    await page.user.click(screen.getByTestId("input-adjustment-item-0"));
    expect(await screen.findByText("Search Items")).toBeInTheDocument();
    await page.user.keyboard("{Tab}");
    expect(screen.getByTestId("input-adjustment-qty-0")).toHaveFocus();
    expect(screen.queryByText("Search Items")).toBeNull();

    await page.user.click(screen.getByTestId("input-adjustment-item-0"));
    await page.user.type(screen.getByTestId("input-adjustment-sidebar-search"), "wool");
    await waitFor(() => expect(screen.queryByTestId(`button-adjustment-suggest-item-${COTTON.id}`)).toBeNull());
    expect(screen.getByTestId(`button-adjustment-suggest-item-${WOOL.id}`)).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-close-adjustment-sidebar"));
    expect(screen.queryByText("Search Items")).toBeNull();
  });

  it("clears a picked item when its name is erased", async () => {
    const page = openAdjustmentForm();
    await chooseLocation(page, "Warehouse");
    await pickItem(page, 0, "cot");
    const cell = screen.getByTestId("input-adjustment-item-0");
    await page.user.click(cell);
    await page.user.clear(cell);
    await page.user.click(screen.getByTestId("input-adjustment-notes"));
    await waitFor(() => expect(cell).toHaveValue(""));
    expect(screen.getByTestId("button-export-production-consumption")).toBeDisabled();
  });
});

describe("Stock adjustment phone rows", () => {
  it("picks items, signs each amount and totals both sides", async () => {
    const page = openAdjustmentForm();
    await chooseLocation(page, "Warehouse");
    const item = screen.getByTestId("input-adjustment-item-mobile-0");
    await page.user.click(item);
    await page.user.type(item, "cot");
    await page.user.click(await screen.findByRole("button", { name: /Cotton Bale\s*Avail: 40/ }));
    await page.user.type(screen.getByTestId("input-adjustment-qty-mobile-0"), "2");
    expect(screen.getByText("-$ 25")).toBeInTheDocument();

    await page.user.click(screen.getByTestId("button-add-adjustment-row-mobile"));
    // The type box only switches when its whole word is replaced (typing after "Consume" keeps it).
    const type = screen.getByTestId("input-adjustment-type-mobile-1");
    await page.user.type(type, "p");
    expect(type).toHaveValue("Consume");
    await page.user.type(type, "p", { initialSelectionStart: 0, initialSelectionEnd: 7 });
    const second = screen.getByTestId("input-adjustment-item-mobile-1");
    await page.user.click(second);
    await page.user.type(second, "den");
    await page.user.click(await screen.findByRole("button", { name: /Denim Roll\s*Avail: 8/ }));
    await page.user.type(screen.getByTestId("input-adjustment-qty-mobile-1"), "1");
    const rate = screen.getByTestId("input-adjustment-rate-mobile-1");
    await page.user.clear(rate);
    await page.user.type(rate, "35");

    expect(screen.getByTestId("input-adjustment-type-mobile-1")).toHaveValue("Produce");
    expect(screen.getByText("+$ 35")).toBeInTheDocument();
    expect(screen.getByTestId("text-adjustment-total")).toHaveTextContent("$ 10");

    await page.user.click(screen.getByTestId("button-remove-adjustment-mobile-0"));
    expect(screen.getByTestId("input-adjustment-item-mobile-0")).toHaveValue(DENIM.name);
    expect(screen.getByTestId("text-adjustment-total")).toHaveTextContent("$ 35");
  });
});

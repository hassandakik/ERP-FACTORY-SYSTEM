/**
 * Bale Stock Entry → Stock Entry tab: scanning codes into the cart, the two
 * product-line limit, quantity/weight edits and the totals they produce, and
 * the checks that keep an entry from being sent.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { choose } from "../invoices/factoryTestKit";
import { cartRows, openStockEntry, scanProduct } from "./stockEntryFixtures";

describe("Bale stock entry cart", () => {
  it("adds scanned products and totals bales and kilograms", async () => {
    const page = openStockEntry();
    expect(await screen.findByText("No items added yet")).toBeInTheDocument();
    await scanProduct(page, "HMD-101");
    await scanProduct(page, "hmd-101");
    await scanProduct(page, "P2");
    expect(cartRows()).toEqual(["row-cart-1", "row-cart-2"]);
    expect(screen.getByTestId("input-qty-1")).toHaveValue("2");
    // A product without a bale weight defaults to 25 kg.
    expect(screen.getByTestId("input-weight-2")).toHaveValue("25");
    expect(screen.getByTestId("text-total-qty")).toHaveTextContent("3");
    expect(screen.getByTestId("text-total-kg")).toHaveTextContent("115.0KG");
    expect(screen.getByTestId("button-confirm-stock-entry")).toHaveTextContent("Confirm & Print Labels (3)");
    const row = screen.getByTestId("row-cart-1");
    expect(within(row).getByText("Dresses")).toBeInTheDocument();
    expect(within(row).getByText("#1")).toBeInTheDocument();
  });

  it("refuses a third product line but keeps growing existing lines", async () => {
    const page = openStockEntry();
    await scanProduct(page, "HMD-101");
    await scanProduct(page, "HMD-202");
    await scanProduct(page, "HMD-303");
    expect((await screen.findAllByText("2-item limit reached")).length).toBeGreaterThan(0);
    expect(cartRows()).toEqual(["row-cart-1", "row-cart-2"]);
    await page.user.click(screen.getByTestId("button-qty-plus-2"));
    await page.user.click(screen.getByTestId("button-qty-plus-2"));
    await page.user.click(screen.getByTestId("button-qty-minus-1"));
    expect(cartRows()).toEqual(["row-cart-2"]);
    expect(screen.getByTestId("input-qty-2")).toHaveValue("3");
  });

  it("recalculates the total weight when the quantity and kg per bale are typed", async () => {
    const page = openStockEntry();
    await scanProduct(page, "HMD-101");
    const qty = screen.getByRole("textbox", { name: "Quantity for LADY DRESS" });
    await page.user.type(qty, "4");
    const weight = screen.getByRole("textbox", { name: "Kilograms per bale for LADY DRESS" });
    await page.user.clear(weight);
    await page.user.type(weight, "42.5");
    expect(screen.getByTestId("text-total-qty")).toHaveTextContent("14");
    expect(screen.getByTestId("text-total-kg")).toHaveTextContent("595.0KG");
    // Arrow keys move between the quantity and weight cells.
    await page.user.click(qty);
    await page.user.keyboard("{ArrowRight}");
    expect(weight).toHaveFocus();
    await page.user.keyboard("{ArrowLeft}");
    expect(qty).toHaveFocus();
    // Emptying the quantity removes the line.
    await page.user.clear(qty);
    expect(cartRows()).toEqual([]);
  });

  it("moves between rows with the up and down arrows and removes a line", async () => {
    const page = openStockEntry();
    await scanProduct(page, "HMD-101");
    await scanProduct(page, "HMD-202");
    await page.user.click(screen.getByTestId("input-weight-1"));
    await page.user.keyboard("{ArrowDown}");
    expect(screen.getByTestId("input-weight-2")).toHaveFocus();
    await page.user.keyboard("{ArrowUp}");
    expect(screen.getByTestId("input-weight-1")).toHaveFocus();
    await page.user.click(screen.getByTestId("input-qty-1"));
    await page.user.keyboard("{ArrowDown}");
    expect(screen.getByTestId("input-qty-2")).toHaveFocus();
    await page.user.keyboard("{ArrowUp}");
    expect(screen.getByTestId("input-qty-1")).toHaveFocus();
    await page.user.click(screen.getByTestId("button-remove-item-1"));
    expect(cartRows()).toEqual(["row-cart-2"]);
  });

  it("reports an unknown code and adds nothing", async () => {
    const page = openStockEntry();
    await screen.findByTestId("input-scan-product");
    await waitFor(() => expect(page.api.callsTo("GET", "/api/factory/bale-products")).toHaveLength(1));
    await page.user.type(screen.getByTestId("input-scan-product"), "ZZZ-9{Enter}");
    expect(await screen.findByText('Unknown product: "ZZZ-9"')).toBeInTheDocument();
    expect(cartRows()).toEqual([]);
    expect(screen.getByTestId("button-confirm-stock-entry")).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });

  it("does not offer inactive products", async () => {
    const page = openStockEntry();
    await page.user.type(await screen.findByTestId("input-scan-product"), "HMD-");
    const list = await screen.findByRole("listbox", { name: "Matching bale products" });
    expect(
      within(list)
        .getAllByRole("option")
        .map((option) => option.id)
    ).toEqual(["factory-product-option-1", "factory-product-option-2", "factory-product-option-3"]);
    await page.user.click(within(list).getByRole("option", { name: /KIDS MIX/ }));
    expect(cartRows()).toEqual(["row-cart-3"]);
  });

  it("picks the only active warehouse and lists only active customers for the logo", async () => {
    const page = openStockEntry();
    await waitFor(() => expect(screen.getByTestId("select-location")).toHaveTextContent("Main Store"));
    await page.user.click(screen.getByTestId("select-customer-logo"));
    expect(await screen.findByRole("option", { name: "Acme Imports" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Dormant Ltd" })).not.toBeInTheDocument();
    await page.user.click(screen.getByRole("option", { name: "Acme Imports" }));
    expect(screen.getByTestId("select-customer-logo")).toHaveTextContent("Acme Imports");
  });

  it("filters the worker list by worker group, pre-selecting the pressing group", async () => {
    const page = openStockEntry();
    await scanProduct(page, "HMD-101");
    await waitFor(() => expect(screen.getByTestId("select-worker-group")).toHaveTextContent("Pressing Team"));
    await page.user.click(screen.getByTestId("select-worker-1"));
    expect(await screen.findByRole("option", { name: "Ali Presser" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Bea Baler" })).not.toBeInTheDocument();
    await page.user.keyboard("{Escape}");
    await choose(page, screen.getByTestId("select-worker-group"), "All Workers");
    await page.user.click(screen.getByTestId("select-worker-1"));
    expect(await screen.findByRole("option", { name: "Bea Baler" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Gone Worker" })).not.toBeInTheDocument();
  });

  it("assigns a customer logo to one cart line and clears it again", async () => {
    const page = openStockEntry({
      api: (api) => api.get("/api/factory/customers/:id/logos", [{ id: 61, name: "Acme Gold" }]),
    });
    await scanProduct(page, "HMD-101");
    await page.user.click(screen.getByRole("button", { name: "Assign customer logo for this bale" }));
    await choose(page, await screen.findByRole("combobox", { name: "Customer" }), "Acme Imports");
    await page.user.click(await screen.findByTestId("bale-logo-option-1-61"));
    const logo = await screen.findByRole("img", { name: "Logo" });
    expect(logo).toHaveAttribute("src", "/api/factory/customer-logos/61/image");
    const assigned = defined(logo.closest("button"), "logo.closest('button')");
    expect(assigned).toHaveAttribute("title", "Custom logo assigned — click to change");
    await page.user.click(assigned);
    await page.user.click(await screen.findByTestId("bale-logo-clear-1"));
    expect(await screen.findByRole("button", { name: "Assign customer logo for this bale" })).toBeInTheDocument();
    expect(page.api.callsTo("GET", "/api/factory/customers/51/logos")).toHaveLength(1);
  });
});

/**
 * Bale Stock Entry → Quick Create Product: an admin authorises, the product is
 * created with the exact body (credentials included) and lands in the cart;
 * the form cannot be sent incomplete, and a refusal is reported.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../../pageHarness";
import { choose } from "../invoices/factoryTestKit";
import { cartRows, openStockEntry, scanProduct } from "./stockEntryFixtures";

const PRODUCTS = "/api/factory/bale-products";

async function authorise(page: ReturnType<typeof openStockEntry>) {
  await page.user.click(await screen.findByTestId("button-quick-create"));
  const auth = await screen.findByRole("alertdialog", { name: "Admin Authorization Required" });
  const authorize = within(auth).getByRole("button", { name: "Authorize" });
  expect(authorize).toBeDisabled();
  await page.user.type(within(auth).getByLabelText("Admin Username"), "  boss ");
  await page.user.type(within(auth).getByLabelText("Admin Password"), "s3cret");
  await page.user.click(authorize);
  return screen.findByRole("dialog", { name: "Quick Create Product" });
}

describe("Bale stock entry quick create", () => {
  it("creates a product with admin authorisation and adds it to the cart", async () => {
    const page = openStockEntry({
      api: (api) =>
        api.post(PRODUCTS, {
          id: 90,
          name: "NEW BLEND",
          code: "P90",
          articleCode: "HMD-1190",
          weightPerBaleKg: "40",
          active: true,
        }),
    });
    const dialog = await authorise(page);
    const create = within(dialog).getByRole("button", { name: "Create & Add to Cart" });
    expect(create).toBeDisabled();
    await choose(page, within(dialog).getByTestId("select-quick-create-grade"), "#1 (HMD11...)");
    await page.user.type(within(dialog).getByLabelText("Name"), "NEW BLEND");
    await page.user.click(within(dialog).getByTestId("select-quick-create-category"));
    expect(screen.queryByRole("option", { name: "Retired" })).not.toBeInTheDocument();
    await page.user.click(await screen.findByRole("option", { name: "Dresses" }));
    await page.user.type(within(dialog).getByLabelText("Weight per Bale (kg)"), "40");
    await page.user.click(create);
    await waitFor(() =>
      expect(page.sent("POST", PRODUCTS)).toEqual([
        {
          name: "NEW BLEND",
          categoryId: 5,
          weightPerBaleKg: "40",
          grade: "#1",
          adminAuth: { username: "boss", password: "s3cret" },
        },
      ])
    );
    expect(await screen.findByText('"NEW BLEND" created with article code HMD-1190')).toBeInTheDocument();
    await waitFor(() => expect(cartRows()).toEqual(["row-cart-90"]));
    expect(screen.getByTestId("input-weight-90")).toHaveValue("40");
  });

  it("does not add a new product to a cart that already has two lines", async () => {
    const page = openStockEntry({
      api: (api) => api.post(PRODUCTS, { id: 91, name: "THIRD", code: "P91", articleCode: "HMD-91", active: true }),
    });
    await scanProduct(page, "HMD-101");
    await scanProduct(page, "HMD-202");
    const dialog = await authorise(page);
    await choose(page, within(dialog).getByTestId("select-quick-create-grade"), "CREAM (HMD10...)");
    await page.user.type(within(dialog).getByLabelText("Name"), "THIRD");
    await page.user.click(within(dialog).getByRole("button", { name: "Create & Add to Cart" }));
    await waitFor(() =>
      expect(page.sent("POST", PRODUCTS)).toEqual([
        { name: "THIRD", grade: "CREAM", adminAuth: { username: "boss", password: "s3cret" } },
      ])
    );
    expect((await screen.findAllByText("2-item limit reached")).length).toBeGreaterThan(0);
    expect(cartRows()).toEqual(["row-cart-1", "row-cart-2"]);
  });

  it("keeps the form open and reports a refused product", async () => {
    const page = openStockEntry({
      api: (api) => api.post(PRODUCTS, respond(403, { message: "Admin credentials rejected" })),
    });
    const dialog = await authorise(page);
    await choose(page, within(dialog).getByTestId("select-quick-create-grade"), "#2 (HMD12...)");
    await page.user.type(within(dialog).getByLabelText("Name"), "REJECTED");
    await page.user.click(within(dialog).getByRole("button", { name: "Create & Add to Cart" }));
    expect(await screen.findByText("Save failed")).toBeInTheDocument();
    expect(screen.getAllByText("Admin credentials rejected").length).toBeGreaterThan(0);
    expect(screen.getByRole("dialog", { name: "Quick Create Product" })).toBeInTheDocument();
    expect(cartRows()).toEqual([]);
  });

  it("sends nothing when admin authorisation is cancelled", async () => {
    const page = openStockEntry();
    await page.user.click(await screen.findByTestId("button-quick-create"));
    const auth = await screen.findByRole("alertdialog", { name: "Admin Authorization Required" });
    await page.user.click(within(auth).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(screen.queryByRole("dialog", { name: "Quick Create Product" })).not.toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });
});

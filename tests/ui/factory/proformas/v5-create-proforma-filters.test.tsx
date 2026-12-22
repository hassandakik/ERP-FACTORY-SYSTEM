/**
 * V5 Create Proforma stock view: the product filters, the catalogue / agreed
 * price shortcuts, keyboard movement between quantities and the phone layout.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { chooseOption } from "./factoryProformasPage";
import { openCreate, ROWS, tile, typeQty } from "./v5ProformaPage";

const shownRows = () =>
  screen
    .queryAllByTestId(/^row-v5-create-/)
    .map((row) =>
      defined(row.getAttribute("data-testid"), "row.getAttribute('data-testid')").replace("row-v5-create-", "")
    );

describe("V5 Create Proforma stock view", () => {
  it("narrows the products with the stock filters", async () => {
    const page = openCreate();
    await screen.findByTestId("row-v5-create-A1");
    expect(shownRows()).toEqual(["A1", "B2"]);
    await page.user.click(screen.getByRole("button", { name: "Show 0-stock (1)" }));
    expect(shownRows()).toEqual(["A1", "B2", "Z4"]);

    await page.user.click(screen.getByRole("button", { name: "Positive Balance Only (1 hidden)" }));
    expect(shownRows()).toEqual(["A1", "B2"]);
    await page.user.click(screen.getByRole("button", { name: "Show all balances (1 hidden)" }));

    await page.user.click(screen.getByRole("button", { name: "Negative Only (1)" }));
    expect(shownRows()).toEqual(["Z4"]);
    expect(screen.getByText("Totals").closest("tr")).toHaveTextContent("(1 products)Total0-2");
    await page.user.type(screen.getByTestId("input-v5-create-search"), "zz");
    expect(shownRows()).toEqual([]);
    await page.user.clear(screen.getByTestId("input-v5-create-search"));
    await chooseOption(page, screen.getByLabelText("Catalog"), "Cotton");
    expect(shownRows()).toEqual(["Z4"]);
    await page.user.click(screen.getByRole("button", { name: "Negative Only (1)" }));
    expect(shownRows()).toEqual(["A1", "Z4"]);

    await chooseOption(page, screen.getByLabelText("Catalog"), "Uncategorized");
    expect(shownRows()).toEqual([]);
    await page.user.click(screen.getByRole("button", { name: "Show Garbage/Wipers (1)" }));
    expect(shownRows()).toEqual(["W3"]);
    await page.user.click(screen.getByRole("button", { name: "Hide Garbage/Wipers (1)" }));

    await chooseOption(page, screen.getByLabelText("Catalog"), "All Catalogs");
    await page.user.type(screen.getByTestId("input-v5-create-search"), "b2");
    expect(shownRows()).toEqual(["B2"]);
    expect(tile("Total Products")).toBe("1");
  });

  it("keeps a wiper line in view once it has a quantity", async () => {
    const page = openCreate();
    await screen.findByTestId("row-v5-create-A1");
    await page.user.click(screen.getByRole("button", { name: "Show Garbage/Wipers (1)" }));
    await typeQty(page, "W3", "1");
    await page.user.click(screen.getByRole("button", { name: "Hide Garbage/Wipers (1)" }));
    expect(shownRows()).toEqual(["A1", "B2", "W3"]);
  });

  it("fills prices from the catalogue selling price", async () => {
    const page = openCreate();
    await screen.findByTestId("row-v5-create-A1");
    await waitFor(() => expect(screen.getByTestId("input-v5-price-A1")).toHaveValue("40"));
    expect(screen.queryByTestId("button-v5-apply-prod-price")).toBeNull();
    await page.user.clear(screen.getByTestId("input-v5-price-B2"));
    await page.user.type(screen.getByTestId("input-v5-price-B2"), "70");
    await page.user.click(screen.getByTestId("button-v5-apply-sell-price"));
    expect(screen.getByTestId("input-v5-price-A1")).toHaveValue("40");
    expect(screen.getByTestId("input-v5-price-B2")).toHaveValue("55");
  });

  it("applies the destination's agreed prices over typed ones", async () => {
    const page = openCreate({
      api: (api) => api.get("/api/factory/customer-price-lists/:id", [{ article_code: "B2", price_per_bale: "58" }]),
    });
    await screen.findByTestId("row-v5-create-A1");
    await chooseOption(page, screen.getByLabelText(/Customer/), "Acme Traders");
    const agreed = screen.getByTestId("button-v5-apply-customer-price");
    expect(agreed).toBeDisabled();
    expect(agreed).toHaveAttribute("title", "No agreed prices saved for this destination yet");
    await page.user.type(screen.getByLabelText(/Destination/), "MALI");
    await waitFor(() => expect(screen.getByTestId("input-v5-price-B2")).toHaveValue("58"));
    await page.user.clear(screen.getByTestId("input-v5-price-B2"));
    await page.user.type(screen.getByTestId("input-v5-price-B2"), "60");
    expect(agreed).toHaveAttribute("title", "Apply 1 agreed price(s) for MALI");
    await page.user.click(agreed);
    expect(screen.getByTestId("input-v5-price-B2")).toHaveValue("58");
    expect(agreed).toHaveTextContent("Agreed Prices(1)");
  });

  it("moves between quantity cells with Enter and the arrow keys", async () => {
    const page = openCreate();
    await screen.findByTestId("row-v5-create-A1");
    await page.user.click(screen.getByTestId("input-v5-qty-A1"));
    await page.user.keyboard("{Enter}");
    expect(screen.getByTestId("input-v5-qty-B2")).toHaveFocus();
    await page.user.keyboard("{ArrowUp}");
    expect(screen.getByTestId("input-v5-qty-A1")).toHaveFocus();
    await page.user.keyboard("{ArrowDown}");
    expect(screen.getByTestId("input-v5-qty-B2")).toHaveFocus();
    await page.user.keyboard("{Escape}");
    expect(screen.getByTestId("input-v5-qty-B2")).not.toHaveFocus();
  });

  it("edits the same draft from the phone layout", async () => {
    const page = openCreate();
    const mobile = within(await screen.findByTestId("v5-create-mobile-lines"));
    await page.user.type(mobile.getByTestId("v5-create-mobile-qty-A1"), "3");
    expect(screen.getByTestId("input-v5-qty-A1")).toHaveValue("3");
    await page.user.click(mobile.getByTestId("v5-create-mobile-mode-per_kg-A1"));
    await page.user.type(mobile.getByTestId("v5-create-mobile-price-A1"), "0.9");
    expect(screen.getByTestId("input-v5-kgprice-A1")).toHaveValue("0.9");
    // 3 bales × 50 kg × 0.90 = 135.00
    expect(screen.getByText("Totals").closest("tr")).toHaveTextContent("150 kg$135.00");
    await page.user.click(mobile.getByTestId("v5-create-mobile-mode-per_bale-A1"));
    await page.user.clear(mobile.getByTestId("v5-create-mobile-price-A1"));
    await page.user.type(mobile.getByTestId("v5-create-mobile-price-A1"), "41");
    expect(screen.getByTestId("input-v5-price-A1")).toHaveValue("41");
    expect(page.writes()).toEqual([]);
  });
  it("keeps the price shortcuts when no product needs a stock filter", async () => {
    openCreate({ rows: ROWS.filter((row) => row.freeToPromise > 0 && row.articleCode !== "W3") });
    await screen.findByTestId("row-v5-create-A1");
    // The toolbar waits for the catalogue, the only reason left to show it.
    expect(await screen.findByTestId("button-v5-apply-sell-price")).toBeEnabled();
    expect(screen.queryByTestId("button-v5-toggle-zero")).toBeNull();
    expect(screen.queryByTestId("button-v5-hide-non-positive")).toBeNull();
    expect(screen.queryByTestId("button-v5-show-negative-only")).toBeNull();
  });

  it("mutes a product with nothing free to promise and switches a kg line back to a bale price", async () => {
    const page = openCreate({
      rows: [
        ...ROWS,
        {
          articleCode: "C5",
          productName: "Committed Bales",
          stockAvailable: 4,
          totalLoaded: 0,
          expectedToLoad: 4,
          freeToPromise: 0,
          totalKg: 0,
          proformaDetails: [],
        },
      ],
    });
    const committed = await screen.findByTestId("row-v5-create-C5");
    const free = within(committed)
      .getAllByRole("cell")
      .find((cell) => cell.textContent === "0");
    expect(free).toHaveClass("text-muted-foreground");

    await page.user.click(screen.getByTestId("button-v5-mode-kg-B2"));
    expect(screen.queryByTestId("input-v5-price-B2")).toBeNull();
    await page.user.click(screen.getByTestId("button-v5-mode-bale-B2"));
    expect(screen.queryByTestId("input-v5-kgprice-B2")).toBeNull();
    expect(screen.getByTestId("input-v5-price-B2")).toHaveValue("55");
  });
});

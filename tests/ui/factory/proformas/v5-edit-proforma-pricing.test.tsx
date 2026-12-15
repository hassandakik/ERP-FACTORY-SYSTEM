/**
 * V5 Edit Proforma price shortcuts and stock filters: catalogue prices, saved
 * agreed prices for the customer, and which product rows stay in view.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../../pageHarness";
import type { FakeApi } from "../../fakeApi";
import { chooseOption } from "./factoryProformasPage";
import { openEdit, tile } from "./v5ProformaPage";

const PROFORMA = {
  id: 41,
  customerId: 5,
  companyId: 1,
  name: "Old PF",
  destination: null,
  isActive: false,
  lines: [
    {
      id: 411,
      articleCode: "A1",
      productName: "Alpha Bales",
      quantity: 2,
      pricePerBale: "40",
      pricingMode: "per_kg",
      pricePerKg: "0.8",
    },
  ],
};

async function openOld(extra?: (api: FakeApi) => void) {
  const page = openEdit("/factory/stock-allocation-v5/proformas/41/edit", {
    api: (api) => {
      api.get("/api/factory/customer-proformas/41", PROFORMA);
      extra?.(api);
    },
  });
  await waitFor(() => expect(screen.getByLabelText(/Proforma Name/)).toHaveValue("Old PF"));
  return page;
}

const shownRows = () =>
  screen
    .queryAllByTestId(/^row-v5-edit-/)
    .map((row) =>
      defined(row.getAttribute("data-testid"), "row.getAttribute('data-testid')").replace("row-v5-edit-", "")
    );

describe("V5 Edit Proforma pricing and filters", () => {
  it("asks an old proforma for its destination and applies saved agreed prices per bale", async () => {
    const page = await openOld((api) =>
      api.get("/api/factory/customer-price-lists/:id", [
        { article_code: "A1", price_per_bale: "44" },
        { article_code: "NOPE", price_per_bale: "9" },
      ])
    );
    expect(screen.getByText(/Old proforma: assign its destination here/)).toBeInTheDocument();
    const agreed = screen.getByTestId("button-edit-v5-apply-customer-price");
    expect(agreed).toBeDisabled();
    await page.user.type(screen.getByLabelText(/Destination/), "MALI");
    await waitFor(() => expect(agreed).toBeEnabled());
    expect(agreed).toHaveAttribute("title", "Apply 2 saved agreed price(s) for this customer");
    // Linking a destination alone leaves the existing per-kg price as it was.
    expect(screen.getByTestId("input-edit-v5-kgprice-A1")).toHaveValue("0.8");

    await page.user.click(agreed);
    expect(
      await screen.findByText("1 matching article price updated. Click Save to save the proforma.")
    ).toBeInTheDocument();
    expect(screen.getByTestId("input-edit-v5-price-A1")).toHaveValue("44");
    // 2 bales × 44
    expect(tile("Total Value")).toBe("88");
    expect(page.writes()).toEqual([]);
  });

  it("says when no saved agreed price matches these products", async () => {
    const page = await openOld((api) =>
      api.get("/api/factory/customer-price-lists/:id", [{ article_code: "NOPE", price_per_bale: "9" }])
    );
    await page.user.type(screen.getByLabelText(/Destination/), "MALI");
    await waitFor(() => expect(screen.getByTestId("button-edit-v5-apply-customer-price")).toBeEnabled());
    await page.user.click(screen.getByTestId("button-edit-v5-apply-customer-price"));
    expect(await screen.findByText("No matching agreed prices")).toBeInTheDocument();
  });

  it("explains when saved agreed prices cannot be loaded", async () => {
    const page = await openOld((api) =>
      api.get("/api/factory/customer-price-lists/:id", respond(500, { message: "down" }))
    );
    await page.user.type(screen.getByLabelText(/Destination/), "MALI");
    await waitFor(
      () =>
        expect(screen.getByTestId("button-edit-v5-apply-customer-price")).toHaveAttribute(
          "title",
          "Could not load saved agreed prices for this customer"
        ),
      { timeout: 6000 }
    );
  });

  it("fills catalogue selling and production prices", async () => {
    const page = await openOld();
    await page.user.click(screen.getByTestId("button-edit-v5-mode-bale-A1"));
    await page.user.click(screen.getByTestId("button-edit-v5-apply-prod-price"));
    expect(screen.getByTestId("input-edit-v5-price-A1")).toHaveValue("30");
    await page.user.click(screen.getByTestId("button-edit-v5-apply-sell-price"));
    expect(screen.getByTestId("input-edit-v5-price-A1")).toHaveValue("40");
    expect(screen.getByTestId("input-edit-v5-price-B2")).toHaveValue("55");
    await page.user.click(screen.getByTestId("button-edit-v5-mode-kg-B2"));
    await page.user.type(screen.getByTestId("input-edit-v5-kgprice-B2"), "2");
    await page.user.type(screen.getByTestId("input-edit-v5-qty-B2"), "1");
    // 2 × 40 + 1 × 60.5 kg × 2
    expect(tile("Total Value")).toBe("201");
  });

  it("filters rows but keeps lines that have a quantity", async () => {
    const page = await openOld();
    expect(shownRows()).toEqual(["A1", "B2", "Z4"]);
    await page.user.click(screen.getByTestId("button-edit-v5-toggle-zero"));
    expect(shownRows()).toEqual(["A1", "B2"]);
    await page.user.click(screen.getByTestId("button-edit-v5-toggle-zero"));
    await page.user.click(screen.getByTestId("button-edit-v5-hide-non-positive"));
    expect(shownRows()).toEqual(["A1", "B2"]);
    await page.user.click(screen.getByTestId("button-edit-v5-hide-non-positive"));
    await page.user.click(screen.getByTestId("button-edit-v5-toggle-garbage-wipers"));
    expect(shownRows()).toEqual(["A1", "B2", "W3", "Z4"]);
    await chooseOption(page, screen.getByLabelText("Catalog"), "Uncategorized");
    expect(shownRows()).toEqual(["W3"]);
    await chooseOption(page, screen.getByLabelText("Catalog"), "Cotton");
    await page.user.type(screen.getByTestId("input-v5-edit-search"), "zero");
    expect(shownRows()).toEqual(["Z4"]);
    await page.user.type(screen.getByTestId("input-edit-v5-qty-Z4"), "3");
    expect(tile("Shortages")).toBe("1");
    expect(screen.getByText("1 product with shortage")).toBeInTheDocument();
  });

  it("moves between quantity cells and edits from the phone layout", async () => {
    const page = await openOld();
    await page.user.click(screen.getByTestId("input-edit-v5-qty-A1"));
    await page.user.keyboard("{Enter}");
    expect(screen.getByTestId("input-edit-v5-qty-B2")).toHaveFocus();
    await page.user.keyboard("{ArrowUp}");
    expect(screen.getByTestId("input-edit-v5-qty-A1")).toHaveFocus();
    await page.user.keyboard("{Escape}");
    expect(screen.getByTestId("input-edit-v5-qty-A1")).not.toHaveFocus();

    const mobile = within(screen.getByTestId("v5-edit-mobile-lines"));
    await page.user.click(mobile.getByTestId("v5-edit-mobile-mode-per_bale-A1"));
    await page.user.clear(mobile.getByTestId("v5-edit-mobile-price-A1"));
    await page.user.type(mobile.getByTestId("v5-edit-mobile-price-A1"), "50");
    await page.user.click(mobile.getByTestId("v5-edit-mobile-mode-per_kg-A1"));
    await page.user.clear(mobile.getByTestId("v5-edit-mobile-price-A1"));
    await page.user.type(mobile.getByTestId("v5-edit-mobile-price-A1"), "1");
    await page.user.type(mobile.getByTestId("v5-edit-mobile-qty-B2"), "1");
    expect(screen.getByTestId("input-edit-v5-qty-B2")).toHaveValue("1");
    await page.user.click(mobile.getByTestId("v5-edit-mobile-clear-A1"));
    expect(screen.getByTestId("input-edit-v5-qty-A1")).toHaveValue("0");
  });
});

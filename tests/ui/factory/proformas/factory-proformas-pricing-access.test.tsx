/**
 * Re-pricing an expanded proforma (agreed, production and selling prices), its
 * export errors, and what View Only and Create Only users may still do.
 */
import { screen, waitFor } from "@testing-library/react";
import { respond } from "../../pageHarness";
import { SUMMER, WINTER, expand, openProformas } from "./factoryProformasPage";

const APPLY = "/api/factory/customer-proformas/11";

describe("Factory proforma re-pricing", () => {
  it("saves the proforma's prices as the destination's agreed prices", async () => {
    const page = openProformas({
      api: (api) =>
        api.post("/api/factory/customer-price-lists/:c/from-proforma/:p", { saved: 2, destination: "MALI" }),
    });
    await expand(page, SUMMER.id);
    await page.user.click(await screen.findByTestId("button-save-agreed-prices-11"));
    await waitFor(() =>
      expect(page.writes()).toEqual([
        { method: "POST", path: "/api/factory/customer-price-lists/5/from-proforma/11", body: {} },
      ])
    );
    expect(
      await screen.findByText("2 prices saved for destination MALI. Existing proformas were not changed.")
    ).toBeInTheDocument();
  });

  it("needs a destination before agreed prices can be saved or applied", async () => {
    const page = openProformas();
    await expand(page, WINTER.id);
    expect(await screen.findByTestId("button-save-agreed-prices-12")).toBeDisabled();
    expect(screen.getByTestId("button-apply-agreed-prices-12")).toBeDisabled();
    expect(screen.getByTestId("button-save-agreed-prices-12")).toHaveAttribute("title", "Assign a destination first");
  });

  it("applies saved agreed prices and summarises what changed", async () => {
    const page = openProformas({
      api: (api) =>
        api.post(`${APPLY}/apply-agreed-prices`, {
          updated: 1,
          unchanged: 1,
          skipped: 3,
          fixed: 2,
          destination: "MALI",
        }),
    });
    await expand(page, SUMMER.id);
    await page.user.click(await screen.findByTestId("button-apply-agreed-prices-11"));
    expect(await screen.findByText("Saved Agreed Prices Applied")).toBeInTheDocument();
    expect(
      screen.getByText("2 matched for MALI. 1 updated, 1 already current, 3 without saved prices, 2 locked.")
    ).toBeInTheDocument();
    expect(page.sent("POST", `${APPLY}/apply-agreed-prices`)).toEqual([{}]);
  });

  it("says when agreed prices were already current or missing", async () => {
    const page = openProformas({
      api: (api) =>
        api.post(`${APPLY}/apply-agreed-prices`, {
          updated: 0,
          unchanged: 2,
          skipped: 0,
          fixed: 0,
          destination: "MALI",
        }),
    });
    await expand(page, SUMMER.id);
    await page.user.click(await screen.findByTestId("button-apply-agreed-prices-11"));
    expect(await screen.findByText("Saved Agreed Prices Already Current")).toBeInTheDocument();

    page.api.post(`${APPLY}/apply-agreed-prices`, {
      updated: 0,
      unchanged: 0,
      skipped: 2,
      fixed: 0,
      destination: "MALI",
    });
    await page.user.click(screen.getByTestId("button-apply-agreed-prices-11"));
    expect(await screen.findByText("No Matching Saved Agreed Prices")).toBeInTheDocument();
  });

  it("applies production and selling prices from the catalogue", async () => {
    const page = openProformas({
      api: (api) => {
        api.post(`${APPLY}/apply-production-prices`, { updated: 2, skipped: 0 });
        api.post(`${APPLY}/apply-catalog-prices`, { updated: 1, skipped: 1 });
      },
    });
    await expand(page, SUMMER.id);
    await page.user.click(await screen.findByTestId("button-apply-production-prices-11"));
    expect(await screen.findByText("2 line(s) updated with production prices")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-apply-selling-prices-11"));
    expect(await screen.findByText("1 line(s) updated, 1 skipped (no selling price)")).toBeInTheDocument();
    expect(page.writes().map((w) => w.path)).toEqual([
      `${APPLY}/apply-production-prices`,
      `${APPLY}/apply-catalog-prices`,
    ]);
  });

  it("reports skipped production prices and failed re-pricing", async () => {
    const page = openProformas({
      api: (api) => {
        api.post(`${APPLY}/apply-production-prices`, { updated: 1, skipped: 1 });
        api.post(`${APPLY}/apply-catalog-prices`, respond(500, { message: "Catalogue offline" }));
        api.post(`${APPLY}/apply-agreed-prices`, respond(500, { message: "Agreed prices offline" }));
        api.post("/api/factory/customer-price-lists/:c/from-proforma/:p", respond(500, { message: "Save offline" }));
      },
    });
    await expand(page, SUMMER.id);
    await page.user.click(await screen.findByTestId("button-apply-production-prices-11"));
    expect(await screen.findByText("1 line(s) updated, 1 skipped (no production price)")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-apply-selling-prices-11"));
    expect(await screen.findByText("Catalogue offline")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-apply-agreed-prices-11"));
    expect(await screen.findByText("Agreed prices offline")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-save-agreed-prices-11"));
    expect(await screen.findByText("Save offline")).toBeInTheDocument();
  });

  it("reports a failed production re-price and a failed export", async () => {
    const page = openProformas({
      api: (api) => {
        api.post(`${APPLY}/apply-production-prices`, respond(500, { message: "Costs offline" }));
        api.get(`${APPLY}/export/excel`, respond(500, { message: "Excel export broke" }));
        api.get(`${APPLY}/export/pdf`, respond(500, { message: "PDF export broke" }));
      },
    });
    await expand(page, SUMMER.id);
    await page.user.click(await screen.findByTestId("button-apply-production-prices-11"));
    expect(await screen.findByText("Costs offline")).toBeInTheDocument();

    await page.user.click(screen.getByTestId("button-export-proforma-11"));
    await page.user.click(await screen.findByTestId("button-export-excel-11"));
    expect(await screen.findByText("Excel export broke")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-export-proforma-11"));
    await page.user.click(await screen.findByTestId("button-export-pdf-11"));
    expect(await screen.findByText("PDF export broke")).toBeInTheDocument();
  });
});

describe("Factory proformas for restricted roles", () => {
  it("lets View Only users read proformas without any way to change them", async () => {
    const page = openProformas({ role: "View Only" });
    await expand(page, SUMMER.id);
    await screen.findByTestId("row-line-101");
    expect(screen.getByTestId("text-quantity-101")).toHaveTextContent("10");
    expect(screen.queryByTestId("button-inline-qty-101")).toBeNull();
    expect(screen.queryByTestId("button-edit-line-101")).toBeNull();
    expect(screen.queryByTestId("button-proforma-menu-11")).toBeNull();
    expect(screen.queryByTestId("button-add-line-11")).toBeNull();
    expect(screen.queryByTestId("button-edit-in-allocation-11")).toBeNull();
    expect(screen.getByTestId("button-toggle-active-proforma-11")).toBeDisabled();
    for (const id of ["save-agreed-prices", "apply-agreed-prices", "apply-production-prices", "apply-selling-prices"]) {
      expect(screen.getByTestId(`button-${id}-11`)).toBeDisabled();
    }
    expect(screen.getByTestId("button-import-excel-proforma")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("hides create and import from Create Only users", async () => {
    const page = openProformas({ role: "Create Only", proformas: [] });
    expect(await screen.findByText("No proformas yet")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "New Proforma" })).toBeNull();
    expect(screen.queryByTestId("button-import-excel-proforma")).toBeNull();
    expect(page.writes()).toEqual([]);
  });

  it("offers no line actions or empty-state add for a View Only user", async () => {
    const page = openProformas({ role: "View Only", detail: { [WINTER.id]: { ...WINTER, lines: [] } } });
    await expand(page, WINTER.id);
    expect(await screen.findByTestId("text-no-lines-12")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add first item" })).toBeNull();
  });

  it("lets an editor add the first item from an empty proforma", async () => {
    const page = openProformas({ detail: { [WINTER.id]: { ...WINTER, lines: [] } } });
    await expand(page, WINTER.id);
    await page.user.click(await screen.findByRole("button", { name: "Add first item" }));
    expect(await screen.findByRole("dialog", { name: "Add Price Line" })).toHaveTextContent("Loading items...");
  });
});

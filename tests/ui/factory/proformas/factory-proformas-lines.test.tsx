/**
 * Price lines inside an expanded proforma card: add (from the catalog or by hand),
 * edit, inline quantity changes and removal, each with its exact request.
 */
import { screen, waitFor } from "@testing-library/react";
import { respond } from "../../pageHarness";
import type { FakeApi } from "../../fakeApi";
import { SUMMER, dialog, expand, openProformas, within } from "./factoryProformasPage";

const CATALOG = [
  { id: 1, code: "A-101", name: "Mixed Cotton", uom: "bale", stockGroup: { name: "Cotton" } },
  { id: 2, code: "C-303", name: "Denim Bales", uom: "bale", stockGroup: null },
];

function withCatalog(api: FakeApi) {
  api.get("/api/stock-items/light", CATALOG);
  api.get("/api/factory/customer-price-lists/:customerId", [{ article_code: "C-303", price_per_bale: "61.5" }]);
  api.post("/api/factory/customer-proforma-lines", { id: 900 });
}

async function openAddLine() {
  const page = openProformas({ api: withCatalog });
  await expand(page, SUMMER.id);
  await page.user.click(await screen.findByTestId("button-add-line-11"));
  return page;
}

describe("Factory proforma price lines", () => {
  it("adds a catalog item with the destination's agreed price filled in", async () => {
    const page = await openAddLine();
    const add = dialog("Add Price Line");
    expect(await within(add).findByText("2 items in catalog")).toBeInTheDocument();
    expect(within(add).getByTestId("button-catalog-item-2")).toHaveTextContent("Denim BalesC-303$61.50");
    expect(page.api.callsTo("GET", "/api/factory/customer-price-lists/5")[0].url).toBe(
      "/api/factory/customer-price-lists/5?destination=MALI"
    );

    await page.user.type(within(add).getByTestId("input-catalog-search"), "zzz");
    expect(within(add).getByText('No items match "zzz"')).toBeInTheDocument();
    await page.user.clear(within(add).getByTestId("input-catalog-search"));
    await page.user.type(within(add).getByTestId("input-catalog-search"), "denim");
    await page.user.click(within(add).getByTestId("button-catalog-item-2"));
    expect(within(add).getByText("Auto-filled from price list — you can override")).toBeInTheDocument();
    expect(within(add).getByTestId("input-line-price")).toHaveValue("61.5");
    expect(within(add).getByTestId("button-confirm-add-line")).toBeDisabled();
    await page.user.type(within(add).getByTestId("input-line-quantity"), "12");
    await page.user.click(within(add).getByTestId("button-confirm-add-line"));

    await waitFor(() => expect(page.sent("POST", "/api/factory/customer-proforma-lines")).toHaveLength(1));
    expect(page.sent("POST", "/api/factory/customer-proforma-lines")[0]).toEqual({
      proformaId: 11,
      articleCode: "C-303",
      productName: "Denim Bales",
      quantity: 12,
      pricePerBale: "61.5",
    });
    expect(await screen.findByText("Line added")).toBeInTheDocument();
  });

  it("lets the user change the chosen catalog item before adding", async () => {
    const page = await openAddLine();
    await page.user.click(await screen.findByTestId("button-catalog-item-1"));
    expect(screen.getByTestId("input-line-price")).toHaveValue("");
    await page.user.click(screen.getByTestId("button-change-item"));
    expect(screen.getByTestId("button-catalog-item-1")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-cancel-add-line"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Add Price Line" })).toBeNull());
    expect(page.writes()).toEqual([]);
  });

  it("adds a manual line with trimmed text", async () => {
    const page = await openAddLine();
    await page.user.click(screen.getByTestId("button-mode-manual"));
    await page.user.type(screen.getByTestId("input-line-article-code"), " Z-9 ");
    await page.user.type(screen.getByTestId("input-line-product-name"), " Rags ");
    await page.user.type(screen.getByTestId("input-line-quantity"), "3");
    // Without a price the line cannot be added.
    expect(screen.getByTestId("button-confirm-add-line")).toBeDisabled();
    await page.user.type(screen.getByTestId("input-line-price"), "7.25");
    await page.user.click(screen.getByTestId("button-confirm-add-line"));

    await waitFor(() =>
      expect(page.sent("POST", "/api/factory/customer-proforma-lines")).toEqual([
        { proformaId: 11, articleCode: "Z-9", productName: "Rags", quantity: 3, pricePerBale: "7.25" },
      ])
    );
  });

  it("keeps the add dialog open when the line is refused", async () => {
    const page = await openAddLine();
    page.api.post("/api/factory/customer-proforma-lines", respond(400, { message: "Duplicate article" }));
    await page.user.click(screen.getByTestId("button-mode-manual"));
    await page.user.click(screen.getByTestId("button-mode-catalog"));
    await page.user.click(screen.getByTestId("button-mode-manual"));
    await page.user.type(screen.getByTestId("input-line-article-code"), "A-101");
    await page.user.type(screen.getByTestId("input-line-product-name"), "Mixed");
    await page.user.type(screen.getByTestId("input-line-quantity"), "1");
    await page.user.type(screen.getByTestId("input-line-price"), "1");
    await page.user.click(screen.getByTestId("button-confirm-add-line"));
    expect(await screen.findByText("Duplicate article")).toBeInTheDocument();
    expect(dialog("Add Price Line")).toBeInTheDocument();
  });

  it("edits a line's name, quantity, price and weight", async () => {
    const page = openProformas({ api: (api) => api.put("/api/factory/customer-proforma-lines/:id", { id: 101 }) });
    await expand(page, SUMMER.id);
    await page.user.click(await screen.findByTestId("button-edit-line-101"));
    const edit = dialog("Edit Price Line");
    expect(within(edit).getByLabelText("Quantity")).toHaveValue("10");
    await page.user.clear(within(edit).getByLabelText("Price per Bale"));
    // A blank price cannot be saved.
    expect(within(edit).getByTestId("button-confirm-edit-line")).toBeDisabled();
    await page.user.type(within(edit).getByLabelText("Price per Bale"), "47");
    await page.user.clear(within(edit).getByLabelText("Quantity"));
    await page.user.type(within(edit).getByLabelText("Quantity"), "12");
    await page.user.type(within(edit).getByLabelText("KG / Bale"), "5");
    await page.user.click(within(edit).getByTestId("button-confirm-edit-line"));

    await waitFor(() =>
      expect(page.sent("PUT", "/api/factory/customer-proforma-lines/101")).toEqual([
        { pricePerBale: "47", productName: "Mixed Cotton", quantity: "12", weightPerBaleKg: "505" },
      ])
    );
    expect(await screen.findByText("Line updated")).toBeInTheDocument();
  });

  it("leaves the weight out when it is cleared and reports a refused edit", async () => {
    const page = openProformas({
      api: (api) => api.put("/api/factory/customer-proforma-lines/:id", respond(400, { message: "Line locked" })),
    });
    await expand(page, SUMMER.id);
    await page.user.click(await screen.findByTestId("button-edit-line-101"));
    await page.user.clear(screen.getByLabelText("KG / Bale"));
    await page.user.click(screen.getByTestId("button-confirm-edit-line"));
    await waitFor(() =>
      expect(page.sent("PUT", "/api/factory/customer-proforma-lines/101")).toEqual([
        { pricePerBale: "45.50", productName: "Mixed Cotton", quantity: "10" },
      ])
    );
    expect(await screen.findByText("Line locked")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-cancel-edit-line"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Edit Price Line" })).toBeNull());
  });

  it("changes a quantity inline with Enter, and ignores an invalid one", async () => {
    const page = openProformas({ api: (api) => api.put("/api/factory/customer-proforma-lines/:id", {}) });
    await expand(page, SUMMER.id);
    await page.user.click(await screen.findByTestId("button-inline-qty-101"));
    const input = screen.getByTestId("input-inline-qty-101");
    await page.user.clear(input);
    await page.user.type(input, "0{Enter}");
    expect(page.writes()).toEqual([]);
    expect(screen.queryByTestId("input-inline-qty-101")).toBeNull();

    await page.user.click(screen.getByTestId("button-inline-qty-102"));
    await page.user.type(screen.getByTestId("input-inline-qty-102"), "{Escape}");
    expect(screen.queryByTestId("input-inline-qty-102")).toBeNull();

    await page.user.click(screen.getByTestId("button-inline-qty-101"));
    await page.user.clear(screen.getByTestId("input-inline-qty-101"));
    await page.user.type(screen.getByTestId("input-inline-qty-101"), "15{Enter}");
    await waitFor(() =>
      expect(page.sent("PUT", "/api/factory/customer-proforma-lines/101")).toEqual([{ quantity: 15 }])
    );
  });

  it("reports a refused inline quantity", async () => {
    const page = openProformas({
      api: (api) => api.put("/api/factory/customer-proforma-lines/:id", respond(409, { message: "Only 4 free" })),
    });
    await expand(page, SUMMER.id);
    await page.user.click(await screen.findByTestId("button-inline-qty-102"));
    await page.user.clear(screen.getByTestId("input-inline-qty-102"));
    await page.user.type(screen.getByTestId("input-inline-qty-102"), "9");
    await page.user.tab();
    expect(await screen.findByText("Only 4 free")).toBeInTheDocument();
  });

  it("removes a line after confirmation", async () => {
    const page = openProformas({ api: (api) => api.delete("/api/factory/customer-proforma-lines/:id", respond(204)) });
    await expand(page, SUMMER.id);
    await page.user.click(await screen.findByTestId("button-delete-line-102"));
    await page.user.click(await screen.findByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(page.writes()).toEqual([
        { method: "DELETE", path: "/api/factory/customer-proforma-lines/102", body: undefined },
      ])
    );
    expect(await screen.findByText("Line deleted")).toBeInTheDocument();
  });

  it("reports a refused line removal", async () => {
    const page = openProformas({
      api: (api) => api.delete("/api/factory/customer-proforma-lines/:id", respond(409, { message: "Line is loaded" })),
    });
    await expand(page, SUMMER.id);
    await page.user.click(await screen.findByTestId("button-delete-line-101"));
    await page.user.click(await screen.findByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Line is loaded")).toBeInTheDocument();
  });
});

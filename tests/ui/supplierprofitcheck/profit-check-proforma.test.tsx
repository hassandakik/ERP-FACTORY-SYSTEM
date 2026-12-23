/** From analysis to order: sources, landing charges, price overrides, the proforma and its files. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { captureDownloads, workbookBytes } from "../downloads";
import { choose, fill } from "../pageControls";
import { phoneViewport } from "../phoneViewport";
import { respond } from "../pageHarness";
import { BASE, item, openCheck } from "./profitCheckPage";

let files: ReturnType<typeof captureDownloads>;
beforeEach(() => {
  files = captureDownloads();
});
afterEach(() => files.restore());

const qty = (id: number) => `input-qty-${id}`;
const commit = (field: string, value: string) => {
  fireEvent.focus(screen.getByTestId(field));
  fill(field, value);
  fireEvent.blur(screen.getByTestId(field));
};

describe("prices and charges", () => {
  it("spreads the landing charges over the bales ordered", async () => {
    await openCheck();
    await screen.findByTestId("row-item-1");
    fill(qty(1), "10");
    fill("input-freight", "30");
    fill("input-duties", "10");
    fill("input-other-charges", "6");
    fill("input-surcharge", "4");
    expect(screen.getByTestId("row-item-1")).toHaveTextContent("25");
    expect(screen.getByText("Extra / Bale", { selector: "div,span,p" }).parentElement).toHaveTextContent("5");
  });

  it("saves a typed price, and removes it again when emptied", async () => {
    const page = await openCheck();
    await screen.findByTestId("row-item-1");
    commit("input-manual-po-price-1", "17.5");
    commit("input-manual-avg-price-1", "33");
    await waitFor(() => expect(page.sent("PUT", `${BASE}/po-overrides`)).toHaveLength(2));
    commit("input-manual-po-price-1", "");
    commit("input-manual-avg-price-1", "");
    await waitFor(() => expect(page.sent("PUT", `${BASE}/po-overrides`)).toHaveLength(4));
    expect(page.sent("PUT", `${BASE}/po-overrides`)).toEqual([
      expect.objectContaining({ supplierId: 4, stockItemId: 1, poPrice: 17.5 }),
      expect.objectContaining({ supplierId: 4, stockItemId: 1, avgPrice: 33 }),
      expect.objectContaining({ supplierId: 4, stockItemId: 1, poPrice: null }),
      expect.objectContaining({ supplierId: 4, stockItemId: 1, avgPrice: null }),
    ]);
  });

  it("compares with the price of a location group", async () => {
    const page = await openCheck();
    await screen.findByTestId("row-item-1");
    page.api.post(`${BASE}/analyze`, [item(1, "Shirts", { groupSellingPrice: 44 }), item(2, "Trousers")]);
    await choose(page, "select-sell-price-source", "Location Group Price");
    await waitFor(() => expect(screen.getByTestId("row-item-1")).toHaveTextContent("44"));
    expect(screen.getByTestId("row-item-2")).toHaveTextContent("No Price");
    expect(page.sent("POST", `${BASE}/analyze`).at(-1)).toMatchObject({ supplierId: 4, locationId: 6 });
  });
});

describe("choosing what to analyse", () => {
  it("loads the items of the ticked containers", async () => {
    const page = await openCheck({
      api: (api) =>
        api.get(`${BASE}/otw-containers`, [
          {
            id: 61,
            container_number: "MSKU1",
            eta: "2026-12-01",
            status: "OTW",
            items_total: "10",
            item_name: null,
            loaded_items_count: "3",
          },
          {
            id: 62,
            container_number: "MSKU2",
            eta: null,
            status: "OTW",
            items_total: null,
            item_name: null,
            loaded_items_count: "0",
          },
        ]),
    });
    await choose(page, "select-source-type", "Containers OTW");
    const box = await screen.findByTestId("container-checkbox-61");
    expect(box).toHaveTextContent("3 items");
    expect(screen.getByTestId("container-checkbox-62")).toHaveTextContent("No items loaded");
    await page.user.click(box);
    await waitFor(() =>
      expect(page.sent("POST", `${BASE}/analyze`).at(-1)).toMatchObject({ supplierId: 4, containerIds: [61] })
    );
    await page.user.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByText(/Select at least one container/)).toBeInTheDocument();
  });

  it("keeps an existing proforma up to date while quantities are typed", async () => {
    const update = `${BASE}/proforma/31/update-items`;
    const page = await openCheck({ api: (api) => api.put(update, {}) });
    page.api.post(`${BASE}/analyze`, [item(1, "Shirts", { proformaQty: 5 }), item(2, "Trousers")]);
    await choose(page, "select-source-type", "Existing Proforma");
    await choose(page, "select-proforma", "PF-31");
    await waitFor(() => expect(screen.getByTestId(qty(1))).toHaveValue("5"));
    expect(screen.queryByTestId("button-create-proforma")).toBeNull();
    fill(qty(2), "7");
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(page.sent("PUT", update)).toEqual([
      expect.objectContaining({
        items: [
          expect.objectContaining({ code: "C1", qty: 5, supplierPrice: 20 }),
          expect.objectContaining({ code: "C2", qty: 7, supplierPrice: 20 }),
        ],
      }),
    ]);
    page.api.put(update, respond(409, { message: "Closed" }));
    fill(qty(2), "8");
    expect(await screen.findByText("Save failed")).toBeInTheDocument();
  });

  it("shows only the columns and statuses chosen", async () => {
    const page = await openCheck();
    await screen.findByTestId("row-item-1");
    await page.user.click(screen.getByTestId("button-columns"));
    await page.user.click(screen.getByTestId("col-toggle-code"));
    expect(screen.getByTestId("row-item-1")).not.toHaveTextContent("C1");
    await page.user.click(screen.getByTestId("button-reset-columns"));
    expect(screen.getByTestId("row-item-1")).toHaveTextContent("C1");
    await page.user.keyboard("{Escape}");
    await page.user.click(screen.getByTestId("button-status-filter"));
    await page.user.click(screen.getByTestId("status-filter-losing"));
    expect(screen.queryByTestId("row-item-1")).toBeNull();
    expect(screen.getByTestId("row-item-2")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-clear-status"));
    expect(screen.getByTestId("row-item-1")).toBeInTheDocument();
  });
});

describe("on a phone", () => {
  const layout = phoneViewport();

  it("shows each item as a card with its details folded away", async () => {
    layout.phone = true;
    const page = await openCheck();
    const cards = await screen.findByTestId("profit-check-cards");
    expect(cards).toHaveTextContent("Shirts");
    commit("input-manual-po-price-1", "17.5");
    await waitFor(() => expect(page.sent("PUT", `${BASE}/po-overrides`)).toHaveLength(1));
    await page.user.click(screen.getAllByRole("button", { name: /More details/ })[0]);
    fill(qty(1), "3");
    expect(screen.getByTestId(qty(1))).toHaveValue("3");
    fill("input-search", "zzz");
    expect(await screen.findByText("No items match your filters")).toBeInTheDocument();
  });
});

describe("the proforma", () => {
  it("saves prices, then the proforma, and downloads its files", async () => {
    const supplierFile = `${BASE}/proforma/90/export-supplier`;
    const page = await openCheck({
      api: (api) => {
        api.put(`${BASE}/po-overrides/bulk`, {});
        api.post(`${BASE}/save-proforma`, { id: 90, reference: "PF-90" });
        api.get(supplierFile, workbookBytes());
        api.post(`${BASE}/export-internal`, workbookBytes());
      },
    });
    await screen.findByTestId("row-item-1");
    expect(screen.getByTestId("button-create-proforma")).toBeDisabled();
    commit("input-manual-po-price-1", "17.5");
    fill(qty(1), "10");
    fill(qty(2), "2");
    await page.user.click(screen.getByTestId("button-create-proforma"));
    expect(await screen.findByText(/1 item\(s\) are cost-losing/)).toBeInTheDocument();
    fill("input-proforma-ref", "PF-90");
    fill("input-proforma-notes", "urgent");
    await page.user.click(screen.getByTestId("button-confirm-save"));
    expect(await screen.findByText("Reference: PF-90")).toBeInTheDocument();
    expect(page.sent("PUT", `${BASE}/po-overrides/bulk`)).toEqual([
      expect.objectContaining({ supplierId: 4, overrides: [{ stockItemId: 1, poPrice: 17.5 }] }),
    ]);
    // The typed price was saved first: the server prices the line from it, not from supplierPrice.
    expect(page.sent("POST", `${BASE}/save-proforma`)).toEqual([
      expect.objectContaining({
        supplierId: 4,
        reference: "PF-90",
        notes: "urgent",
        items: [
          expect.objectContaining({ code: "C1", qty: 10, supplierPrice: 20 }),
          expect.objectContaining({ code: "C2", qty: 2, supplierPrice: 20 }),
        ],
      }),
    ]);
    await waitFor(() => expect(files.files).toHaveLength(1));
    await page.user.click(screen.getByTestId("button-export-internal-bar"));
    await waitFor(() => expect(files.files).toHaveLength(2));
    expect(page.sent("POST", `${BASE}/export-internal`)[0]).toMatchObject({
      supplierName: "Atlas Traders",
      proformaRef: "PF-90",
      rows: [
        { code: "C1", qty: 10, effectivePoPrice: 17.5, effectiveSellPrice: 30 },
        { code: "C2", qty: 2, effectivePoPrice: 20, effectiveSellPrice: 15 },
      ],
    });
    page.api.get(supplierFile, respond(500, { message: "No template" }));
    await page.user.click(screen.getByTestId("button-export-supplier-bar"));
    expect(await screen.findByText("Export failed")).toBeInTheDocument();
  });

  it("saves no proforma when its prices were refused, and shows a refused proforma", async () => {
    const page = await openCheck({
      api: (api) => {
        api.put(`${BASE}/po-overrides/bulk`, respond(409, { message: "Prices are locked" }));
        api.post(`${BASE}/save-proforma`, respond(409, { message: "Reference used" }));
      },
    });
    await screen.findByTestId("row-item-1");
    commit("input-manual-po-price-1", "17.5");
    fill(qty(1), "10");
    await page.user.click(screen.getByTestId("button-create-proforma"));
    await page.user.click(await screen.findByTestId("button-confirm-save"));
    expect(await screen.findByText("Prices are locked")).toBeInTheDocument();
    expect(page.sent("POST", `${BASE}/save-proforma`)).toEqual([]);
    page.api.put(`${BASE}/po-overrides/bulk`, {});
    await page.user.click(screen.getByTestId("button-confirm-save"));
    expect(await screen.findByText("Reference used")).toBeInTheDocument();
    expect(screen.getByTestId("button-confirm-save")).toBeInTheDocument();
  });
});

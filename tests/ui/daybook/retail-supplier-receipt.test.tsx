/**
 * Daybook: a retail supplier stock receipt. Shows what was received with unit
 * and line costs, and refuses to show a receipt whose posting no longer matches
 * the Daybook row it was opened from.
 */
import React from "react";
import { screen, within } from "@testing-library/react";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import Daybook from "@/pages/daybook/Daybook";
import { ADMIN, daybookApi, page, voucher } from "./daybookFixtures";
import {
  RetailSupplierReceiptDetails,
  RetailSupplierReceiptDialog,
} from "@/pages/daybook/RetailSupplierReceiptDetails";

const URL = "/api/retail/supplier-import/history/:id";
const receipt = (over: Record<string, unknown> = {}) => ({
  operationId: 21,
  voucherId: 300,
  currency: "USD",
  purchaseTotal: "84.00",
  baseTotal: "84.00",
  invoiceReference: "INV-7781",
  invoiceDate: "2026-11-30",
  supplierName: "Lusaka Wholesale",
  locationName: "Downtown Store",
  sackCode: "SK-09",
  sackReference: null,
  movementsMatch: true,
  totalUnits: 7,
  items: [
    {
      rowNumber: 1,
      variantId: 101,
      brand: "Acme",
      name: "Linen Shirt",
      category: "Shirts",
      color: "Blue",
      size: "M",
      barcode: "200001",
      quantity: 4,
      unitCost: "15.00",
      imageUrls: [],
    },
    {
      rowNumber: 2,
      variantId: 102,
      brand: "Acme",
      name: "",
      category: "Belts",
      color: null,
      size: null,
      barcode: "200003",
      quantity: 3,
      unitCost: "8.00",
      imageUrls: [],
    },
  ],
  ...over,
});

const mount = (ui: React.ReactElement, api: RenderPageOptions["api"]) =>
  renderPage(ui, { company: { companyType: "retail" }, api });
const table = () => screen.getByRole("table");
const cells = (row: HTMLElement) =>
  within(row)
    .getAllByRole("cell")
    .map((c) => c.textContent);

describe("Retail supplier receipt in Daybook", () => {
  it("lists the received items with unit and line costs and the receipt total", async () => {
    mount(<RetailSupplierReceiptDetails companyId={1} receiptId={21} voucherId={300} />, (api) =>
      api.get(URL, receipt())
    );
    expect(screen.getByText("Loading stock receipt…")).toBeInTheDocument();
    expect(await screen.findByText("INV-7781")).toBeInTheDocument();
    expect(screen.getByText("Lusaka Wholesale")).toBeInTheDocument();
    expect(screen.getByText("SK-09")).toBeInTheDocument();
    const [, shirt, belt, total] = within(table()).getAllByRole("row");
    expect(cells(shirt).slice(1)).toEqual(["Acme Linen ShirtShirts · Blue · M · 200001", "4", "$15", "$60"]);
    expect(cells(belt).slice(1)).toEqual(["Acme BeltsBelts · 200003", "3", "$8", "$24"]);
    expect(cells(total)).toEqual(["Total", "7", "", "$84"]);
    expect(screen.queryByText(/Zero-value stock receipt/)).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("flags a receipt whose movements do not reconcile and marks missing costs", async () => {
    mount(<RetailSupplierReceiptDetails companyId={1} receiptId={21} voucherId={300} />, (api) =>
      api.get(URL, receipt({ movementsMatch: false, items: [{ ...receipt().items[0], unitCost: null }] }))
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Receipt movement history does not reconcile; review in Inventory."
    );
    expect(within(table()).getAllByText("Not recorded")).toHaveLength(2);
  });

  it("refuses a receipt now posted to a different voucher, and retries", async () => {
    let calls = 0;
    const view = mount(<RetailSupplierReceiptDetails companyId={1} receiptId={21} voucherId={300} />, (api) =>
      api.get(URL, () => (calls++ === 0 ? receipt({ voucherId: 301 }) : receipt()))
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not load the linked receipt. Refresh Daybook or try again."
    );
    await view.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("INV-7781")).toBeInTheDocument();
  });

  it("shows a zero-value receipt opened from its Daybook row, and closes", async () => {
    const onClose = vi.fn();
    const view = mount(<RetailSupplierReceiptDialog companyId={1} receiptId={21} onClose={onClose} />, (api) =>
      api.get(
        URL,
        receipt({
          voucherId: null,
          purchaseTotal: "0",
          baseTotal: "0",
          items: [{ ...receipt().items[0], unitCost: "0" }],
        })
      )
    );
    const dialog = screen.getByRole("dialog", { name: "Stock Receipt" });
    expect(within(dialog).getByText("RETAIL-SUP-21")).toBeInTheDocument();
    expect(
      await within(dialog).findByText("Zero-value stock receipt. No financial posting or supplier balance change.")
    ).toBeInTheDocument();
    await view.user.click(within(dialog).getAllByRole("button", { name: "Close" })[0]);
    expect(onClose).toHaveBeenCalled();
  });

  it("refuses a zero-value receipt that now carries a cost", async () => {
    mount(<RetailSupplierReceiptDialog companyId={1} receiptId={21} onClose={() => undefined} />, (api) =>
      api.get(URL, receipt({ voucherId: null }))
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load the linked receipt.");
  });

  it("explains a failed load", async () => {
    mount(<RetailSupplierReceiptDetails companyId={1} receiptId={21} voucherId={300} />, (api) =>
      api.get(URL, respond(500, {}))
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load the linked receipt.");
  });

  it("shows the received items inside the Daybook details of the receipt's journal", async () => {
    const view = renderPage(<Daybook user={ADMIN} />, {
      route: "/daybook",
      company: { companyType: "retail" },
      api: daybookApi(page([voucher(300, "Journal", "84.00", { voucherNumber: "RETAIL-SUP-21" })]), (api) => {
        api.get("/api/vouchers/:id/view-entries", { entries: [] });
        api.get(URL, receipt());
      }),
    });
    await view.user.click(await screen.findByTitle("View detail"));
    const dialog = await screen.findByRole("dialog", { name: "Voucher Details" });
    expect(await within(dialog).findByText("INV-7781")).toBeInTheDocument();
    expect(within(dialog).getByText("Lusaka Wholesale")).toBeInTheDocument();
  });
});

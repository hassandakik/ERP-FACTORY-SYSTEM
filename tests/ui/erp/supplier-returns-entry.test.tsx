/** Returning offloaded bales to suppliers: rows typed or from Excel, matched to containers, reviewed and posted once. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import FactorySupplierReturns from "@/pages/factory/supplier-returns/FactorySupplierReturns";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { captureDownloads, sheetRows, workbookFile } from "../settings/workbooks";

const BASE = "/api/erp/supplier-returns";
const source = (offloadItemId: number, extra: object = {}) => ({
  offloadItemId,
  offloadId: 500 + offloadItemId,
  containerId: offloadItemId,
  containerNumber: `CONT-${offloadItemId}`,
  supplierId: 3,
  supplierName: "Atlas",
  stockItemId: 9,
  locationId: 1,
  supplierCount: 1,
  currencyCount: 1,
  currency: "USD",
  code: "A1",
  name: "Mixed Shirts",
  originalQty: "20",
  returnedQty: "2",
  remainingQty: "18",
  availableQty: "10",
  unitPurchaseCost: "4",
  unitLandedCost: "5",
  averageCost: "4.5",
  ...extra,
});
const row = (number: number, quantity: string, extra: object = {}) => ({
  row: number,
  code: `A${number}`,
  quantity,
  status: "matched",
  suggestedOffloadItemId: 11,
  candidates: [source(11), source(12), source(13, { currency: "EUR" }), source(14, { supplierId: 4 })],
  ...extra,
});
const BATCH = {
  id: 7,
  returnDate: "2026-02-01",
  fileName: null,
  reason: "Damaged",
  createdBy: "Rana",
  totalQty: "3",
  supplierCreditUsd: "12",
  inventoryReductionUsd: "15",
  lineCount: 1,
};
const DETAIL = {
  id: 1,
  articleCode: "A1",
  itemName: "Mixed Shirts",
  containerNumber: "CONT-11",
  offloadId: 511,
  supplier: "Atlas",
  quantity: "3",
  supplierCreditUsd: "12",
  inventoryReductionUsd: "15",
  voucherNumber: "SR-1",
  sourcePurchaseRate: "4",
  requestedRows: [{ inputRow: 1, requestedArticleCode: "A1", allocatedQuantity: "3", requestedQuantity: "3" }],
};

function open(options: RenderPageOptions = {}) {
  return renderPage(<FactorySupplierReturns />, {
    appMode: "erp",
    route: "/supplier-returns",
    ...options,
    api: (api) => {
      api.get(`${BASE}/suppliers`, { rows: [{ id: 3, name: "Atlas" }] });
      api.get(`${BASE}/history`, { rows: [] });
      options.api?.(api);
    },
  });
}
type Page = ReturnType<typeof open>;
const add = async (page: Page, code: string, quantity: string) => {
  await page.user.type(await screen.findByLabelText("Article code / alias"), code);
  fireEvent.change(screen.getByRole("textbox", { name: "Qty" }), { target: { value: quantity } });
  await page.user.click(screen.getByRole("button", { name: "Add article" }));
};
const map = (page: Page) => page.user.click(screen.getByRole("button", { name: /^(Map|Match)/ }));

afterEach(() => vi.restoreAllMocks());

describe("supplier returns", () => {
  it("lets a row be split over containers and holds it until the quantities fit", async () => {
    const page = open({
      api: (api) => api.post(`${BASE}/preview`, { rows: [row(1, "12")], supplierId: null }),
    });
    await add(page, "A1", "0");
    expect(await screen.findByText(/Enter a valid article code and quantity/)).toBeInTheDocument();
    await page.user.clear(screen.getByLabelText("Article code / alias"));
    await add(page, "A1", "12");
    await map(page);
    // 12 is more than the 10 in stock.
    const container = await screen.findByRole("combobox", { name: /container.* 1 .* 1$/i });
    expect(within(container).queryByRole("option", { name: /CONT-13/ })).toBeNull();
    const verified = screen.getByRole("checkbox", { name: /I verified the supplier/ });
    expect(verified).toBeDisabled();
    const quantity = (line: number) =>
      screen.getByRole("textbox", { name: new RegExp(`quantity.* 1 .* ${line}$`, "i") });
    fireEvent.change(quantity(1), { target: { value: "6" } });
    expect(verified).toBeDisabled();
    fireEvent.change(quantity(1), { target: { value: "10" } });
    await page.user.click(screen.getByRole("button", { name: /^\+ / }));
    expect(verified).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: /Remove.* 2 .*1$/ }));
    expect(screen.queryByRole("textbox", { name: /quantity.* 1 .* 2$/i })).toBeNull();
    fireEvent.change(container, { target: { value: "12" } });
    fireEvent.change(quantity(1), { target: { value: "12" } });
    expect(verified).toBeDisabled();
  });

  it("posts typed rows once, keeping them from being posted again", async () => {
    let answer: object = respond(409, { message: "Period closed" });
    const page = open({
      api: (api) =>
        api.post(`${BASE}/preview`, { rows: [row(1, "3")], supplierId: null }).post(`${BASE}/commit`, () => answer),
    });
    await add(page, "A1", "3");
    await map(page);
    await page.user.type(screen.getByLabelText("Reference / reason (optional)"), "Damaged");
    fireEvent.change(screen.getByLabelText("Return date"), { target: { value: "2026-02-01" } });
    await page.user.click(await screen.findByRole("checkbox", { name: /I verified the supplier/ }));
    await page.user.click(screen.getByRole("button", { name: "Confirm & post supplier returns" }));
    expect(await screen.findByText("Period closed")).toBeInTheDocument();
    answer = { id: 7, totalQty: "3", replayed: false };
    await page.user.click(screen.getByRole("button", { name: "Confirm & post supplier returns" }));
    const receipt = /Batch #7: Original offload retained/;
    expect(await screen.findByText(receipt)).toBeInTheDocument();
    const [first, second] = page.sent("POST", `${BASE}/commit`) as Array<Record<string, unknown>>;
    expect(second.requestKey).toBe(first.requestKey);
    expect(second).toMatchObject({
      reason: "Damaged",
      returnDate: "2026-02-01",
      lines: [{ offloadItemId: 11, quantity: "3.000" }],
      requestedRows: [{ code: "A1", quantity: "3", allocations: [{ offloadItemId: 11, quantity: "3" }] }],
    });
    expect(screen.getByRole("button", { name: /^(Map|Match)/ })).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Clear entered rows" }));
    expect(screen.queryByText(receipt)).toBeNull();
    await add(page, "A2", "1");
    expect(screen.getByRole("button", { name: /^(Map|Match)/ })).toBeEnabled();
  });

  it("reads rows from Excel for one supplier, and refuses a bad file or a failed match", async () => {
    let answer: object = respond(500, { message: "Try later" });
    const page = open({ api: (api) => api.post(`${BASE}/preview`, () => answer) });
    const file = await screen.findByLabelText(/Excel|upload/i, { selector: "input" });
    await page.user.upload(
      file,
      await workbookFile(
        [
          ["article_code", "qty"],
          ["A1", 0],
        ],
        "bad.xlsx"
      )
    );
    expect(await screen.findByText(/required at Excel row 2/)).toBeInTheDocument();
    await page.user.upload(
      file,
      await workbookFile(
        [
          ["Article Code", "QTY"],
          ["A1", 2],
        ],
        "returns.xlsx"
      )
    );
    expect(await screen.findByText(/1 rows loaded/)).toBeInTheDocument();
    await page.user.click(screen.getByRole("combobox", { name: "Supplier (optional)" }));
    await page.user.click(await screen.findByRole("option", { name: "Atlas" }));
    await map(page);
    expect(await screen.findByText("Try later")).toBeInTheDocument();
    answer = {
      supplierId: 3,
      rows: [
        row(1, "2"),
        row(2, "1", { candidates: [], suggestedOffloadItemId: null }),
        row(3, "1", { suggestedOffloadItemId: null }),
      ],
    };
    await map(page);
    expect(await screen.findByRole("checkbox", { name: /I verified the supplier/ })).toBeDisabled();
    expect(page.sent("POST", `${BASE}/preview`).at(-1)).toEqual({
      rows: [{ code: "A1", quantity: "2" }],
      supplierId: 3,
    });
    const saved = captureDownloads();
    await page.user.click(screen.getByRole("button", { name: "Export matched Excel" }));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0].name).toBe("ERP_Supplier_Return_Container_Matches.xlsx");
    await page.user.click(screen.getByRole("button", { name: /template/i }));
    await waitFor(() => expect(saved).toHaveLength(2));
    expect(JSON.stringify(await sheetRows(saved[1].blob))).toContain("ITEM001");
  });

  it("shows and exports a posted return, and says when it cannot be read", async () => {
    let answer: object = respond(500, { message: "Not now" });
    const page = open({
      api: (api) => api.get(`${BASE}/history`, { rows: [BATCH] }).get(`${BASE}/history/7`, () => answer),
    });
    await page.user.click(await screen.findByRole("button", { name: "#7 (view)" }));
    expect(await screen.findByText("Not now")).toBeInTheDocument();
    const exportBatch = within(screen.getByTestId("supplier-return-batch-7")).getAllByRole("button")[1];
    await page.user.click(exportBatch);
    expect(await screen.findByText("Excel export failed")).toBeInTheDocument();
    answer = {
      rows: [
        DETAIL,
        {
          ...DETAIL,
          id: 2,
          quantity: "0",
          supplierCreditUsd: "0",
          inventoryReductionUsd: "0",
          requestedRows: null,
          sourcePurchaseRate: null,
        },
      ],
    };
    await page.user.click(screen.getByRole("button", { name: "#7 (view)" }));
    expect(await screen.findByText("#1: 3/3")).toBeInTheDocument();
    expect(screen.getAllByText("$3.00").length).toBeGreaterThan(0);
    await page.user.click(screen.getByRole("button", { name: "#7 (hide)" }));
    expect(screen.queryByText("#1: 3/3")).toBeNull();
    const saved = captureDownloads();
    await page.user.click(exportBatch);
    await waitFor(() => expect(saved[0]?.name).toBe("ERP_Supplier_Return_Batch_7.xlsx"));
    await page.user.click(screen.getByRole("button", { name: "Refresh" }));
  });

  it("says when history or suppliers cannot be loaded", async () => {
    open({
      api: (api) => api.get(`${BASE}/history`, respond(500, {})).get(`${BASE}/suppliers`, respond(500, {})),
    });
    expect(await screen.findByText(/Unable to load history/)).toBeInTheDocument();
    expect(await screen.findByText("Unable to load supplier list")).toBeInTheDocument();
  });
});

/** Developer data tools that change stock from an Excel file or by hand. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { DataToolsTab } from "@/pages/settings/DataToolsTab";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { captureDownloads, sheetRows, workbookFile } from "./workbooks";

afterEach(() => vi.restoreAllMocks());

const locations = [
  { id: 11, name: "Main" },
  { id: 12, name: "Warehouse" },
];
const items = [
  { id: 7, code: "BLT", name: "Bolt" },
  { id: 8, code: "NUT", name: "Nut" },
];
const stock = [
  { stockItemId: 7, stockItemName: "Bolt", stockItemCode: "BLT", quantity: "8" },
  { stockItemId: 8, stockItemName: "Nut", stockItemCode: "NUT", quantity: "20" },
];
const SILENT = "/api/inventory/silent-production";

function open(options: RenderPageOptions = {}) {
  return renderPage(<DataToolsTab />, {
    role: "Developer",
    ...options,
    api: (api) => {
      api.get("/api/locations", locations);
      api.get("/api/stock-items/light", items);
      api.get(/^\/api\/inventory-by-location\/\d+$/, stock);
      options.api?.(api);
    },
  });
}
type Page = ReturnType<typeof open>;

async function choose(page: Page, testId: string, option: string) {
  await page.user.click(await screen.findByTestId(testId));
  await page.user.click(await screen.findByRole("option", { name: option }));
}

describe("location cost price override", () => {
  const URL_PATH = "/api/locations/11/import-cost-prices";
  async function upload(page: Page, rows: unknown[][]) {
    await choose(page, "select-location-cost-price-import", "Main");
    await page.user.click(screen.getByTestId("button-open-cost-price-import"));
    await page.user.upload(await screen.findByLabelText("Excel File"), await workbookFile(rows, "costs.xlsx"));
  }

  it("previews the new costs and applies them to the chosen location", async () => {
    const page = open({ api: (api) => api.post(URL_PATH, { updated: 2 }) });
    await upload(page, [
      ["barcode", "costPrice"],
      ["BLT", 12.5],
      ["NUT", "3"],
    ]);
    expect(await screen.findByText("12.50")).toBeInTheDocument();
    expect(screen.getByText(/2 cost updates ready/)).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-apply-cost-price-import"));
    expect(await screen.findByText("Updated cost prices: 2.")).toBeInTheDocument();
    expect(page.sent("POST", URL_PATH)).toEqual([
      {
        updates: [
          { barcode: "BLT", costPrice: 12.5 },
          { barcode: "NUT", costPrice: 3 },
        ],
      },
    ]);
    await page.user.click(screen.getByTestId("button-cost-price-import-close"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("refuses the whole file when a barcode or a cost is not usable, instead of reading 1,250 as 1", async () => {
    const page = open();
    await upload(page, [
      ["barcode", "costPrice"],
      ["BLT", "1,250"],
      ["", 4],
      ["NUT", 0],
      ["OK", 5],
    ]);
    expect(await screen.findByText("Row 2: Cost price must be greater than 0")).toBeInTheDocument();
    expect(screen.getByText("Row 3: Barcode is required")).toBeInTheDocument();
    expect(screen.getByText("Row 4: Cost price must be greater than 0")).toBeInTheDocument();
    expect(screen.getByTestId("button-apply-cost-price-import")).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);
  });

  it.each([
    [
      "Missing Required Columns",
      [
        ["code", "costPrice"],
        ["BLT", 1],
      ],
    ],
    ["Empty File", [["barcode", "costPrice"]]],
  ])("explains a file it cannot use: %s", async (title, rows) => {
    const page = open();
    await upload(page, rows);
    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(screen.getByTestId("button-apply-cost-price-import")).toBeDisabled();
  });

  it("reports an unreadable file and a refused import", async () => {
    const page = open({ api: (api) => api.post(URL_PATH, respond(400, { message: "Unknown barcode BLT" })) });
    await upload(page, [
      ["barcode", "costPrice"],
      ["BLT", 2],
    ]);
    await waitFor(() => expect(screen.getByTestId("button-apply-cost-price-import")).toBeEnabled());
    await page.user.click(screen.getByTestId("button-apply-cost-price-import"));
    expect(await screen.findByText(/Unknown barcode BLT/)).toBeInTheDocument();
    expect(screen.getByTestId("button-apply-cost-price-import")).toBeEnabled();
    await page.user.upload(screen.getByLabelText("Excel File"), new File(["nope"], "bad.xlsx"));
    expect(await screen.findByText("Error Reading File")).toBeInTheDocument();
  });

  it("downloads a template with the two required columns", async () => {
    const files = captureDownloads();
    const page = open();
    await choose(page, "select-location-cost-price-import", "Main");
    await page.user.click(screen.getByTestId("button-open-cost-price-import"));
    await page.user.click(await screen.findByTestId("button-download-cost-price-template"));
    await waitFor(() => expect(files).toHaveLength(1));
    expect(files[0].name).toBe("cost_price_import_template.xlsx");
    expect((await sheetRows(files[0].blob))[0]).toEqual(["barcode", "costPrice"]);
  });
});

describe("silent production / consumption by hand", () => {
  async function openManual(page: Page) {
    await page.user.click(await screen.findByTestId("button-open-silent-production"));
    await choose(page, "select-silent-prod-location", "Main");
  }
  async function pick(page: Page, term: string, id: number) {
    await page.user.type(screen.getByTestId("input-silent-prod-search"), term);
    await page.user.click(await screen.findByTestId(`button-silent-prod-search-item-${id}`));
  }

  it("shows the stock before and after, then posts the entered lines", async () => {
    const page = open({ api: (api) => api.post(SILENT, { success: true, applied: 1 }) });
    await openManual(page);
    await page.user.type(screen.getByTestId("input-silent-prod-search"), "zzz");
    expect(screen.getByText("No items found")).toBeInTheDocument();
    await page.user.clear(screen.getByTestId("input-silent-prod-search"));
    await pick(page, "bl", 7);
    expect(screen.getByTestId("text-current-qty-1")).toHaveTextContent("8");
    await page.user.type(screen.getByTestId("input-silent-prod-qty-1"), "5");
    expect(screen.getByTestId("text-new-qty-1")).toHaveTextContent("13");
    await page.user.type(screen.getByTestId("input-silent-prod-rate-1"), "2.5");
    await page.user.click(screen.getByTestId("button-silent-prod-apply"));
    expect(await screen.findByText("Applied 1 item(s) silently")).toBeInTheDocument();
    expect(page.sent("POST", SILENT)).toEqual([
      { locationId: "11", type: "Production", items: [{ stockItemId: "7", quantity: "5", rate: "2.5" }] },
    ]);
    await page.user.click(screen.getByTestId("button-silent-prod-close"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("consumes at no rate, warns below zero, and says why a posting failed", async () => {
    const page = open({ api: (api) => api.post(SILENT, respond(400, { message: "Period is locked" })) });
    await openManual(page);
    await page.user.click(screen.getByTestId("button-type-consumption"));
    await pick(page, "Nut", 8);
    await page.user.type(screen.getByTestId("input-silent-prod-qty-1"), "30");
    expect(screen.getByTestId("text-new-qty-1")).toHaveTextContent("-10");
    await page.user.click(screen.getByTestId("button-silent-prod-apply"));
    expect(await screen.findByText(/Period is locked/)).toBeInTheDocument();
    expect(screen.getByTestId("input-silent-prod-qty-1")).toHaveValue("30");
    expect(page.sent("POST", SILENT)).toEqual([
      { locationId: "11", type: "Consumption", items: [{ stockItemId: "8", quantity: "30", rate: "0" }] },
    ]);
  });

  it("adds an item once and lets lines be removed", async () => {
    const page = open();
    await openManual(page);
    await pick(page, "Bolt", 7);
    await pick(page, "Bolt", 7);
    await page.user.click(screen.getByTestId("button-add-prod-row"));
    expect(screen.getAllByTestId(/^input-silent-prod-item-/)).toHaveLength(3);
    await page.user.click(screen.getByTestId("button-remove-prod-row-0"));
    expect(screen.getByTestId("input-silent-prod-item-0")).toHaveValue("Bolt");
    expect(screen.getByTestId("button-silent-prod-apply")).toBeDisabled();
    await page.user.click(screen.getByTestId("button-silent-prod-cancel"));
    expect(page.writes()).toEqual([]);
  });
});

describe("silent production / consumption from Excel", () => {
  const sheet = [
    ["Code", "Name", "Qty Change", "Rate"],
    ["BLT", "", 5, 2],
    ["", "Nut", -30, ""],
    ["ZZZ", "Ghost", 4, 1],
  ];
  async function openImport(page: Page, rows = sheet) {
    await page.user.click(await screen.findByTestId("button-open-silent-production"));
    await page.user.click(screen.getByTestId("button-mode-import"));
    await choose(page, "select-silent-prod-location", "Main");
    await waitFor(() => expect(page.api.callsTo("GET", "/api/inventory-by-location/11")).toHaveLength(1));
    await page.user.upload(screen.getByTestId("input-silent-import-file"), await workbookFile(rows));
    await screen.findByTestId("button-silent-import-apply");
  }

  it("previews matches and posts additions and removals separately, skipping unknown items", async () => {
    const page = open({ api: (api) => api.post(SILENT, { applied: 1 }) });
    await openImport(page);
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText("1 production")).toBeInTheDocument();
    expect(dialog.getByText("1 consumption")).toBeInTheDocument();
    expect(dialog.getByText("1 unmatched")).toBeInTheDocument();
    expect(dialog.getByText("Will reach 0")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-silent-import-apply"));
    expect(await screen.findByText("Applied 2 item(s) silently")).toBeInTheDocument();
    expect(page.sent("POST", SILENT)).toEqual([
      { locationId: "11", type: "Production", items: [{ stockItemId: "7", quantity: "5", rate: "2" }] },
      { locationId: "11", type: "Consumption", items: [{ stockItemId: "8", quantity: "30", rate: "0" }] },
    ]);
  });

  it("does not add the same stock twice when the removals fail and are retried", async () => {
    let refuse = true;
    const page = open({
      api: (api) =>
        api.post(SILENT, ({ body }) =>
          refuse && JSON.stringify(body).includes("Consumption")
            ? respond(400, { message: "Not enough stock" })
            : { applied: 1 }
        ),
    });
    await openImport(page);
    await page.user.click(screen.getByTestId("button-silent-import-apply"));
    expect(await screen.findByText(/Not enough stock/)).toBeInTheDocument();
    refuse = false;
    await page.user.click(screen.getByTestId("button-silent-import-apply"));
    expect(await screen.findByText(/Applied \d item/)).toBeInTheDocument();
    const types = page.sent("POST", SILENT).map((body) => JSON.stringify(body).includes("Production"));
    expect(types).toEqual([true, false, false]);
  });

  it("asks for a location first, clears a preview and exports it", async () => {
    const files = captureDownloads();
    const page = open();
    await page.user.click(await screen.findByTestId("button-open-silent-production"));
    await page.user.click(screen.getByTestId("button-mode-import"));
    await page.user.upload(screen.getByTestId("input-silent-import-file"), await workbookFile(sheet));
    expect(await screen.findByText("Select a location first")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-download-silent-template"));
    await waitFor(() => expect(files).toHaveLength(1));
    expect((await sheetRows(files[0].blob))[0]).toEqual(["Code", "Name", "Qty Change", "Rate"]);

    await choose(page, "select-silent-prod-location", "Main");
    await waitFor(() => expect(page.api.callsTo("GET", "/api/inventory-by-location/11")).toHaveLength(1));
    await page.user.upload(screen.getByTestId("input-silent-import-file"), await workbookFile(sheet));
    await page.user.click(await screen.findByTestId("button-export-silent-excel"));
    await waitFor(() => expect(files).toHaveLength(2));
    expect(await sheetRows(files[1].blob)).toEqual([
      ["Item Name", "Qty"],
      ["Bolt", 13],
      ["Nut", 0],
    ]);
    await page.user.click(screen.getByTestId("button-clear-silent-import"));
    expect(screen.getByTestId("label-silent-import-dropzone")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });
});

describe("silent stock transfer", () => {
  const PARSE = "/api/inventory/silent-transfer/parse";
  const APPLY = "/api/inventory/silent-transfer/apply";
  const line = {
    rowNum: 2,
    barcode: "BLT",
    stockItemId: 7,
    stockItemName: "Bolt",
    uom: "pc",
    quantity: 3,
    currentStock: 8,
    averageRate: 2,
    afterTransfer: 5,
  };
  const short = {
    ...line,
    rowNum: 3,
    barcode: "NUT",
    stockItemId: 8,
    stockItemName: "Nut",
    quantity: 30,
    currentStock: 20,
    afterTransfer: -10,
    warnReason: "Insufficient stock",
  };
  const parsed = {
    validItems: [line],
    warnItems: [short],
    errorLines: [{ rowNum: 4, barcode: "ZZZ", reason: "Barcode not found" }],
  };

  async function validate(page: Page) {
    await page.user.click(await screen.findByTestId("button-open-silent-transfer"));
    await choose(page, "select-silent-source", "Main");
    await page.user.click(screen.getByTestId("select-silent-destination"));
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["Warehouse"]);
    await page.user.click(screen.getByRole("option", { name: "Warehouse" }));
    await page.user.upload(
      screen.getByLabelText("Excel File"),
      await workbookFile([
        ["Barcode", "Quantity"],
        ["BLT", 3],
      ])
    );
    await page.user.click(screen.getByTestId("button-silent-transfer-parse"));
  }

  it("moves only the valid lines unless the short ones are included", async () => {
    const page = open({
      api: (api) => {
        api.post(PARSE, parsed);
        api.post(APPLY, { success: true });
      },
    });
    await validate(page);
    expect(await screen.findByText("Barcode not found")).toBeInTheDocument();
    expect(screen.getByTestId("button-silent-transfer-apply")).toHaveTextContent("Apply Transfer (1 item)");
    await page.user.click(screen.getByRole("checkbox", { name: "Include anyway" }));
    await page.user.click(screen.getByTestId("button-silent-transfer-apply"));
    expect(await screen.findByText("Transfer Complete")).toBeInTheDocument();
    expect(page.sent("POST", APPLY)).toEqual([
      { sourceLocationId: 11, destinationLocationId: 12, items: [line, short] },
    ]);
    await page.user.click(screen.getByTestId("button-silent-transfer-close"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("returns to the file step with the reason when validation or the transfer is refused", async () => {
    let step = 0;
    const page = open({
      api: (api) => {
        api.post(PARSE, () => (step++ === 0 ? respond(400, { message: "No Barcode column" }) : { validItems: [line] }));
        api.post(APPLY, respond(400, { message: "Stock changed meanwhile" }));
      },
    });
    await validate(page);
    expect(await screen.findByText("No Barcode column")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-silent-transfer-parse"));
    await page.user.click(await screen.findByTestId("button-silent-transfer-apply"));
    expect(await screen.findByText(/Stock changed meanwhile/)).toBeInTheDocument();
    expect(screen.getByTestId("button-silent-transfer-parse")).toBeEnabled();
  });

  it("has nothing to apply when no line can move", async () => {
    const page = open({ api: (api) => api.post(PARSE, { validItems: [], warnItems: [], errorLines: [] }) });
    await validate(page);
    expect(await screen.findByText("No transferable items found in the file.")).toBeInTheDocument();
    expect(screen.getByTestId("button-silent-transfer-apply")).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByTestId("button-silent-transfer-parse")).toBeInTheDocument();
  });
});

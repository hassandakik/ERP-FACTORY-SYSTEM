// @vitest-environment node
/**
 * The file-reading side of the supplier import, on real files: an .xlsx built
 * with ExcelJS (node environment), the receipt-label plan built
 * from the server-confirmed receipt and the idempotency key used for intake.
 */
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { makeRetailIdempotencyKey } from "@/pages/retail/retailIdempotency";
import { parseRetailSupplierImportRows } from "@/pages/retail/retailSupplierImportDraft";
import { parseRetailSupplierSpreadsheetFile } from "@/pages/retail/retailSupplierImportSpreadsheet";
import {
  buildRetailSupplierReceiptLabelItems,
  planRetailReceiptLabelJob,
} from "@/pages/retail/retailSupplierReceiptLabels";

async function xlsxFile(rows: unknown[][]): Promise<File> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Supplier Stock");
  for (const row of rows) sheet.addRow(row);
  const buffer = (await workbook.xlsx.writeBuffer()) as ArrayBuffer;
  return new File([buffer], "sack.xlsx");
}

describe("supplier spreadsheet (.xlsx)", () => {
  it("reads rich-text headers and refuses numeric barcodes and SKUs Excel may have mangled", async () => {
    const file = await xlsxFile([
      [
        { richText: [{ text: "Cate" }, { text: "gory" }] },
        "Brand",
        "Qty",
        "Cost",
        "Price",
        "Barcode",
        "SKU",
        "Main Image",
      ],
      ["Shirts", "Zara", 2, 3.25, 9, 123456789, 42, "a.jpg"],
      ["Shirts", "Zara", 1, { formula: "1+1", result: 2 }, 5, "ZR-2", "SKU-2", ""],
    ]);
    const rows = await parseRetailSupplierSpreadsheetFile(file);
    expect(
      rows.map((parsed) => [
        parsed.rowNumber,
        parsed.name,
        parsed.quantity,
        parsed.costPrice,
        parsed.errors,
        parsed.warnings,
      ])
    ).toEqual([
      [
        2,
        "Zara Shirts Default One Size",
        2,
        3.25,
        [
          "SKU was stored as a number in Excel; format the column as Text and restore its original digits",
          "Barcode was stored as a number in Excel; format the column as Text and restore its original digits",
        ],
        ["Image columns are ignored by supplier stock import"],
      ],
      [3, "Zara Shirts Default One Size", 1, 2, [], []],
    ]);
  });

  it.each([[], ["Cost"], ["Cost Price"], ["Cost", "Cost-Price"]].map((costHeaders) => ({ costHeaders })))(
    "ignores spreadsheet costs for sack contents with columns $costHeaders",
    async ({ costHeaders }) => {
      const file = await xlsxFile([
        ["Category", "Qty", "Price", ...costHeaders],
        ["Shirts", 2, 9, ...costHeaders.map(() => 400)],
      ]);
      const [row] = await parseRetailSupplierSpreadsheetFile(file, { costMode: "sack" });
      expect(row).toMatchObject({ quantity: 2, sellingPrice: 9, costPrice: 0, errors: [] });
    }
  );

  it("caps an import at 5,000 rows", async () => {
    const rows: unknown[][] = [["Category", "Quantity", "Cost Price", "Selling Price"]];
    for (let index = 0; index < 5001; index += 1) rows.push(["Shirts", 1, 1, 1]);
    await expect(parseRetailSupplierSpreadsheetFile(await xlsxFile(rows))).rejects.toThrow(
      "Maximum 5,000 rows per import"
    );
  });

  it("enforces field lengths and duplicate SKUs", () => {
    const [first, second] = parseRetailSupplierImportRows([
      {
        rowNumber: 2,
        values: {
          Category: "C".repeat(161),
          Brand: "B".repeat(121),
          Size: "S".repeat(101),
          Quantity: "1",
          Cost: "1",
          Price: "1",
          SKU: "X".repeat(192),
          Description: "d".repeat(5001),
        },
      },
      {
        rowNumber: 3,
        values: {
          "Item Name": "Named",
          Category: "Shirts",
          Quantity: "1",
          Cost: "1",
          Price: "1",
          SKU: "x".repeat(192),
          Size: "L",
        },
      },
    ]);
    expect(first.errors).toEqual([
      "SKU must be 191 characters or fewer",
      "Item Name must be 240 characters or fewer (including automatically generated names)",
      "Brand must be 120 characters or fewer",
      "Category must be 160 characters or fewer",
      "Size and Color must be 100 characters or fewer",
      "Description must be 5000 characters or fewer",
    ]);
    expect(second.errors).toEqual(["SKU must be 191 characters or fewer", "Duplicate SKU (also Excel row 2)"]);
  });
});

describe("supplier receipt labels", () => {
  const excel = [{ rowNumber: 2, name: "Shirt", brand: "Zara", color: "Blue", size: "" }];

  it("adds up received quantities per variant and titles labels from the spreadsheet", () => {
    expect(
      buildRetailSupplierReceiptLabelItems(
        [
          { rowNumber: 2, variantId: 50, barcode: "ZR-1", quantity: 3 },
          { rowNumber: 9, variantId: 50, barcode: "ZR-1", quantity: 4 },
          { rowNumber: 7, variantId: 51, barcode: "ZR-2", quantity: 1 },
        ],
        excel
      )
    ).toEqual([
      { variantId: 50, barcode: "ZR-1", title: "Zara · Shirt · Blue / One Size", receivedQuantity: 7 },
      { variantId: 51, barcode: "ZR-2", title: "ZR-2", receivedQuantity: 1 },
    ]);
  });

  it("refuses receipts that disagree about a variant's barcode or carry invalid lines", () => {
    expect(() =>
      buildRetailSupplierReceiptLabelItems(
        [
          { rowNumber: 2, variantId: 50, barcode: "ZR-1", quantity: 1 },
          { rowNumber: 3, variantId: 50, barcode: "ZR-9", quantity: 1 },
        ],
        excel
      )
    ).toThrow("Receipt rows disagree about the same variant barcode");
    expect(() =>
      buildRetailSupplierReceiptLabelItems([{ rowNumber: 2, variantId: 50, barcode: "ZR-1", quantity: 0 }], excel)
    ).toThrow("A saved supplier receipt has invalid barcode label data");
    expect(() =>
      buildRetailSupplierReceiptLabelItems(
        [
          { rowNumber: 2, variantId: 50, barcode: "ZR-1", quantity: Number.MAX_SAFE_INTEGER },
          { rowNumber: 3, variantId: 50, barcode: "ZR-1", quantity: 1 },
        ],
        excel
      )
    ).toThrow("Received label count exceeds supported range");
  });

  it("plans one print job of at most the limit, selected variants only", () => {
    const items = [{ variantId: 1 }, { variantId: 2 }, { variantId: 3 }];
    expect(planRetailReceiptLabelJob(items, { 1: 300, 2: 50, 3: 400 }, new Set([1, 3]))).toEqual([
      { variantId: 1, copies: 300 },
      { variantId: 3, copies: 200 },
    ]);
    expect(planRetailReceiptLabelJob(items, { 1: 0 }, new Set([1, 2]), 10)).toEqual([]);
    expect(() => planRetailReceiptLabelJob(items, {}, new Set(), 501)).toThrow("Invalid label print job limit");
    expect(() => planRetailReceiptLabelJob(items, { 1: -1 }, new Set([1]))).toThrow("Invalid pending receipt labels");
  });
});

describe("retail idempotency key", () => {
  it("uses randomUUID, or 128 random bits where it is missing", () => {
    expect(makeRetailIdempotencyKey("retail-sale")).toMatch(/^retail-sale-[0-9a-f-]{36}$/);
    // Older WebViews: shadow the prototype method with an own `undefined` property.
    Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true });
    try {
      expect(makeRetailIdempotencyKey("intake")).toMatch(/^intake-[0-9a-f]{32}$/);
      expect(makeRetailIdempotencyKey("x".repeat(300))).toHaveLength(191);
    } finally {
      delete (crypto as { randomUUID?: unknown }).randomUUID;
    }
  });
});

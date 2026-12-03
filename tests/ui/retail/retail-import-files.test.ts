// @vitest-environment node
/**
 * The file-reading side of the supplier import, on real files: an .xlsx built
 * with ExcelJS and image ZIPs built with JSZip (node environment, because JSZip
 * rejects ArrayBuffers from the jsdom realm). Also the receipt-label plan built
 * from the server-confirmed receipt and the idempotency key used for intake.
 */
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { makeRetailIdempotencyKey } from "@/pages/retail/retailIdempotency";
import { parseRetailSupplierImportRows, type RetailSupplierImportRow } from "@/pages/retail/retailSupplierImportDraft";
import { parseRetailSupplierSpreadsheetFile } from "@/pages/retail/retailSupplierImportSpreadsheet";
import { matchRetailSupplierImages, readRetailSupplierImageZip } from "@/pages/retail/retailSupplierImageZip";
import {
  buildRetailSupplierReceiptLabelItems,
  planRetailReceiptLabelJob,
} from "@/pages/retail/retailSupplierReceiptLabels";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0]);
const GIF = new TextEncoder().encode("GIF89a....");
const WEBP = new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ");

async function zipFile(entries: Record<string, Uint8Array | string>, name = "photos.zip"): Promise<File> {
  const zip = new JSZip();
  for (const [path, data] of Object.entries(entries)) zip.file(path, data);
  return new File([await zip.generateAsync({ type: "uint8array" })], name, { type: "application/zip" });
}

async function xlsxFile(rows: unknown[][]): Promise<File> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Supplier Stock");
  for (const row of rows) sheet.addRow(row);
  const buffer = (await workbook.xlsx.writeBuffer()) as ArrayBuffer;
  return new File([buffer], "sack.xlsx");
}

function row(overrides: Partial<RetailSupplierImportRow>): RetailSupplierImportRow {
  return parseRetailSupplierImportRows([
    { rowNumber: 2, values: { Category: "Shirts", Quantity: "1", "Cost Price": "1", "Selling Price": "2" } },
  ]).map((parsed) => ({ ...parsed, ...overrides }))[0];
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

describe("supplier image ZIP", () => {
  it("extracts supported images by lower-case file name and ignores other files", async () => {
    const archive = await readRetailSupplierImageZip(
      await zipFile({
        "Shirts/Blue.JPG": JPEG,
        "red.png": PNG,
        "anim.gif": GIF,
        "tile.webp": WEBP,
        "notes.txt": "x",
        "__MACOSX/._Blue.JPG": "x",
      })
    );
    expect(archive.filename).toBe("photos.zip");
    expect(archive.imageCount).toBe(4);
    expect([...archive.images.keys()].sort()).toEqual(["anim.gif", "blue.jpg", "red.png", "tile.webp"]);
    expect(archive.images.get("blue.jpg")?.type).toBe("image/jpeg");
  });

  it.each([
    [
      "a file that is not a ZIP",
      () => Promise.resolve(new File(["x"], "photos.rar")),
      "Choose a valid image ZIP (maximum 50 MB).",
    ],
    [
      "an image whose content is not its extension",
      () => zipFile({ "blue.jpg": PNG }),
      "Image file extension/content mismatch: blue.jpg",
    ],
    [
      "two images with the same name",
      () => zipFile({ "a/blue.jpg": JPEG, "b/BLUE.jpg": JPEG }),
      "Duplicate image filename in ZIP: blue.jpg",
    ],
    [
      "no images at all",
      () => zipFile({ "notes.txt": "x" }),
      "ZIP contains no supported JPG, PNG, WEBP or GIF images.",
    ],
    [
      "an image path escaping the archive",
      () => zipFile({ "../evil.jpg": JPEG }),
      "Unsafe image path in ZIP: evil.jpg",
    ],
  ])("refuses %s", async (_case, build, message) => {
    await expect(readRetailSupplierImageZip(await build())).rejects.toThrow(message);
  });

  it("matches each row's images and explains every one it cannot use", async () => {
    const archive = await readRetailSupplierImageZip(await zipFile({ "blue.jpg": JPEG }));
    const rows = [
      row({
        rowNumber: 2,
        mainImage: "Folder/BLUE.jpg",
        extraImages: ["missing.png", "https://cdn/x.jpg", "notes.txt"],
      }),
      row({ rowNumber: 3, mainImage: "", extraImages: ["a.jpg", "b.jpg", "c.jpg", "d.jpg", "e.jpg"] }),
      row({ rowNumber: 4, mainImage: "blue.jpg", extraImages: ["BLUE.jpg"] }),
    ];
    const matched = matchRetailSupplierImages(rows, archive);
    expect(matched.get(2)?.files.map((file) => file.name)).toEqual(["blue.jpg"]);
    expect(matched.get(2)?.errors).toEqual([
      "Image not found in ZIP: missing.png",
      "Use image filenames from the ZIP, not external image URLs",
      "Unsupported image filename: notes.txt",
    ]);
    expect(matched.get(3)?.errors[0]).toBe("Maximum 4 pictures per color/size variant");
    expect(matched.get(4)).toEqual({
      files: [archive.images.get("blue.jpg")],
      errors: ["Duplicate image reference: BLUE.jpg"],
    });
    expect(matchRetailSupplierImages([rows[0]], null).get(2)?.errors[0]).toBe(
      "Upload the image ZIP to match: Folder/BLUE.jpg"
    );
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

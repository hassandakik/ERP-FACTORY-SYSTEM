import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { parseRetailSupplierSpreadsheetFile } from "../client/src/pages/retail/retailSupplierImportSpreadsheet";
import { retailSupplierPurchaseSchema } from "../server/services/retail/retail-supplier-purchase/parseRetailSupplierPurchase";
import { parseRetailSupplierImportRows, RETAIL_SUPPLIER_TEMPLATE_COLUMNS } from "../client/src/pages/retail/retailSupplierImportDraft";
import {
  retailSupplierFileMagicMatches,
  RETAIL_SUPPLIER_ALLOWED_IMAGE_TYPES,
  RETAIL_SUPPLIER_ALLOWED_INVOICE_TYPES,
} from "../server/services/retail/retail-sack-custody/retailSupplierImportFileValidation";

function source(overrides: Record<string, unknown> = {}) {
  return [{
    rowNumber: 2,
    values: {
      "Item Name": "Running Shoes", Category: "Shoes", Brand: "Acme",
      Color: "Black", Size: "42", Quantity: 6,
      "Cost Price": "5.2000", "Selling Price": "19.9900",
      Barcode: "", SKU: "", ...overrides,
    },
  }];
}

describe("Phase 7 supplier import source-level contract", () => {
  it("omits image columns from the new template and accepts older sheets without a ZIP", () => {
    expect(RETAIL_SUPPLIER_TEMPLATE_COLUMNS).not.toContain("Main Image");
    expect(RETAIL_SUPPLIER_TEMPLATE_COLUMNS).not.toContain("Extra Images");
    expect(RETAIL_SUPPLIER_TEMPLATE_COLUMNS).toEqual([
      "Category", "Brand", "Size", "Color", "Quantity", "Cost Price", "Selling Price",
    ]);
    const [row] = parseRetailSupplierImportRows(source({ "Main Image": "old.jpg", "Extra Images": "back.jpg" }));
    expect(row.errors).toEqual([]);
    expect(row.warnings).toContain("Image columns are ignored by supplier stock import");
  });

  it("reads a seven-column XLSX and produces a valid purchase payload without any removed fields", async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Supplier Stock");
    sheet.addRow([...RETAIL_SUPPLIER_TEMPLATE_COLUMNS]);
    sheet.addRow(["MEN PANT", "CYCLE", "36", "GREY", 2, 1, 15]);
    const buffer = await workbook.xlsx.writeBuffer();
    const file = { arrayBuffer: async () => Uint8Array.from(new Uint8Array(buffer)).buffer } as File;
    const [row] = await parseRetailSupplierSpreadsheetFile(file);
    expect(row.errors).toEqual([]);
    expect(row).toMatchObject({
      name: "CYCLE MEN PANT GREY 36", quantity: 2, costPrice: 1, sellingPrice: 15,
      sku: "", barcode: "", description: "", mainImage: "", extraImages: [],
    });
    const purchase = retailSupplierPurchaseSchema.parse({
      idempotencyKey: "seven-column-import-test",
      supplierId: 1, locationId: 1, invoiceReference: "TEST-1", invoiceDate: "2026-11-28",
      lines: [{ ...row, imageUrls: [] }],
    });
    expect(purchase.lines[0]).toMatchObject({ name: row.name, barcode: "", sku: "", imageUrls: [] });
  });

  it("preserves legacy explicit names and catches duplicate generated variants", () => {
    const values = { Category: "MEN PANT", Brand: "CYCLE", Color: "GREY", Size: "36",
      Quantity: 1, "Cost Price": 1, "Selling Price": 15 };
    const rows = parseRetailSupplierImportRows([
      { rowNumber: 2, values },
      { rowNumber: 3, values: { ...values, Brand: "cycle", Color: "grey" } },
    ]);
    expect(rows[0].errors).toEqual([]);
    expect(rows[1].errors.join(" ")).toMatch(/duplicate product\/size\/color/i);
    expect(parseRetailSupplierImportRows(source())[0].name).toBe("Running Shoes");
  });

  it("accepts deliberate text barcodes with leading zeroes", () => {
    const [row] = parseRetailSupplierImportRows(source({ Barcode: "0000123456789" }));
    expect(row.errors).toEqual([]);
    expect(row.barcode).toBe("0000123456789");
  });

  it("blocks numeric Excel barcodes and SKUs that can silently lose leading zeroes", () => {
    const [row] = parseRetailSupplierImportRows(source({ Barcode: 123456789012, SKU: 1002 }));
    expect(row.errors.join(" ")).toMatch(/barcode was stored as a number/i);
    expect(row.errors.join(" ")).toMatch(/sku was stored as a number/i);
  });

  it("keeps client length limits aligned with server purchase schema", () => {
    expect(parseRetailSupplierImportRows(source({ "Item Name": "x".repeat(241) }))[0].errors.join(" ")).toMatch(/240/);
    expect(parseRetailSupplierImportRows(source({ Brand: "x".repeat(121) }))[0].errors.join(" ")).toMatch(/120/);
    expect(parseRetailSupplierImportRows(source({ Description: "x".repeat(5001) }))[0].errors.join(" ")).toMatch(/5000/);
  });

  it("accepts real PDF and JPEG headers only under allowed type", () => {
    const pdf = Buffer.from("%PDF-1.7 invoice").toString("base64");
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString("base64");
    expect(RETAIL_SUPPLIER_ALLOWED_INVOICE_TYPES.has("application/pdf")).toBe(true);
    expect(RETAIL_SUPPLIER_ALLOWED_IMAGE_TYPES.has("application/pdf")).toBe(false);
    expect(retailSupplierFileMagicMatches("application/pdf", pdf)).toBe(true);
    expect(retailSupplierFileMagicMatches("image/jpeg", jpeg)).toBe(true);
    expect(retailSupplierFileMagicMatches("image/jpeg", pdf)).toBe(false);
  });

  it("rejects fake image headers, unsafe Base64, and unsupported content types", () => {
    const fake = Buffer.from("<script>alert(1)</script>").toString("base64");
    expect(retailSupplierFileMagicMatches("image/png", fake)).toBe(false);
    expect(retailSupplierFileMagicMatches("image/svg+xml", fake)).toBe(false);
    expect(retailSupplierFileMagicMatches("image/jpeg", "!!!")).toBe(false);
  });

  it("recognizes WEBP and GIF signatures without reading full uploaded files", () => {
    const webp = Buffer.from("RIFF0000WEBP\0\0", "binary").toString("base64");
    const gif = Buffer.from("GIF89a123456").toString("base64");
    expect(retailSupplierFileMagicMatches("image/webp", webp)).toBe(true);
    expect(retailSupplierFileMagicMatches("image/gif", gif)).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import {
  createHmdCurrentStateSourceBindings,
  HMD_CURRENT_STATE_REPORT_SOURCES,
} from "../server/services/hmdConnector/reportSourceBindings";

describe("HMD canonical current-state source bindings", () => {
  it("exposes the reviewed domain batch with closed bounded contracts", () => {
    const bindings = createHmdCurrentStateSourceBindings({
      erpCommit: "e".repeat(40),
      principalUserId: "synthetic-user",
    });
    expect(bindings).toHaveLength(14);
    expect(bindings.map((binding) => binding.name)).toHaveLength(new Set(bindings.map((binding) => binding.name)).size);
    expect(bindings.map((binding) => binding.resource)).toEqual(
      expect.arrayContaining([
        "inventory.items",
        "purchasing.supplier_partner",
        "logistics.erp",
        "retail.sales",
        "properties.contracts",
        "factory.bales",
      ])
    );
    for (const binding of bindings) {
      expect(binding.querySchema.additionalProperties).toBe(false);
      expect(binding.rowSchema.additionalProperties).toBe(false);
      expect(binding.reviewId).toContain("eeeeeeeeeeee");
    }
    expect(HMD_CURRENT_STATE_REPORT_SOURCES).toHaveLength(14);
  });

  it("rejects invalid revisions, principals, duplicates and period sources", () => {
    expect(() => createHmdCurrentStateSourceBindings({ erpCommit: "main", principalUserId: "x" })).toThrow();
    expect(() => createHmdCurrentStateSourceBindings({ erpCommit: "e".repeat(40), principalUserId: "" })).toThrow();
    expect(() =>
      createHmdCurrentStateSourceBindings({
        erpCommit: "e".repeat(40),
        principalUserId: "x",
        sources: ["stock-item-master", "stock-item-master"],
      })
    ).toThrow();
  });
});

import { renderRows } from "../server/services/hmdConnector/reportFiles";
import ExcelJS from "exceljs";
it("exports literal text, exact money and multilingual content with a scope sheet", async () => {
  const page = {
    companyId: 7,
    hasMore: false,
    generatedAt: "2026-12-22T00:00:00Z",
    rows: [{ recordId: "123", data: { name: "=1+1", total: "9007199254740993.25", label: "بيروت" } }],
  };
  const excel = await renderRows("hmd_report_test", "xlsx", page, {});
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(new Uint8Array(excel).buffer);
  expect(book.worksheets[0].getRow(2).values).toEqual([undefined, "123", "=1+1", "9007199254740993.25", "بيروت"]);
  expect(book.worksheets[1].getCell("B3").value).toBe("7");
  const pdf = await renderRows("hmd_report_test", "pdf", page, {});
  expect(Buffer.from(pdf).subarray(0, 5).toString()).toBe("%PDF-");
});

import { describe, expect, it } from "vitest";
import { PDF } from "@shared/reportColors";
import { PRINT, brandCssVariables, reportPrintCss, usesPrintStyles } from "@shared/printStyles";

describe("printed report styles", () => {
  it("lets the page take the company's accent colour, with the standard one as fallback", () => {
    expect(PRINT.brand).toBe(`var(--report-brand, ${PDF.brand})`);
    expect(Object.fromEntries(brandCssVariables("#0F766E"))).toMatchObject({ "--report-brand": "#0F766E" });
    expect(brandCssVariables(PDF.brand)).toEqual([]);
  });

  it("sets the paper the report asks for", () => {
    expect(reportPrintCss({ landscape: true, margin: "9mm" })).toContain("@page { size: A4 landscape; margin: 9mm; }");
    expect(reportPrintCss()).toContain("size: A4 portrait");
  });

  it("tells a report from a label or a receipt", () => {
    expect(usesPrintStyles(`<style>${reportPrintCss()}</style>`)).toBe(true);
    expect(usesPrintStyles("<style>.label{width:50mm}</style>")).toBe(false);
  });
});

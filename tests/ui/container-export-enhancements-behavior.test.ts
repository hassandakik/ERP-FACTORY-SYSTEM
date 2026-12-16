/**
 * containerExportEnhancements is loaded from index.html. On a container page
 * it (1) restyles the plain "Container Items" Excel export into the supplier
 * document — supplier title, container and truck row, rows sorted by name,
 * quantity and value totals — and (2) turns Print into a no-cost PDF listing
 * description and quantity only. Elsewhere, Print stays the browser's.
 *
 * The first case caught a real defect: ExcelJS's spliceRows(1, rowCount) did
 * not remove the raw rows, so the rebuilt sheet was appended below them.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** The jspdf-autotable options this suite reads back. */
interface AutoTableOptionsDouble {
  head?: unknown[][];
  body: unknown[][];
  didDrawPage?: () => void;
  didParseCell?: (data: Record<string, unknown>) => void;
}

const pdf = vi.hoisted(() => ({
  saved: [] as string[],
  texts: [] as string[],
  tables: [] as AutoTableOptionsDouble[],
}));

vi.mock("jspdf", () => ({
  jsPDF: class {
    internal = { pageSize: { getWidth: () => 210 } };
    setFillColor = vi.fn();
    rect = vi.fn();
    setTextColor = vi.fn();
    setFont = vi.fn();
    setFontSize = vi.fn();
    text(value: string) {
      pdf.texts.push(value);
    }
    save(name: string) {
      pdf.saved.push(name);
    }
  },
}));
vi.mock("jspdf-autotable", () => ({
  default: (_doc: unknown, options: AutoTableOptionsDouble) => {
    pdf.tables.push(options);
    options.didDrawPage?.();
    options.didParseCell?.({
      section: "body",
      row: { index: options.body.length - 1 },
      column: { index: 2 },
      cell: { styles: {} },
    });
  },
}));

const exportPayload = {
  container: { containerNumber: "MSKU 123/4", numberPlate: "AB-123", supplierName: "Fallback Supplier" },
  supplier: { code: "SUP-9", legalName: "Supplier Nine" },
  purchaseOrders: [
    {
      currency: "USD",
      freight: "100.00",
      surcharge: "0",
      fumigation: "25.00",
      documentCharges: "10.00",
      discount: "5.00",
      otherCharges: "2.50",
      lineItems: [
        { stockItemName: "Zeta shoes", quantity: "3" },
        { stockItemName: "alpha bags", quantity: "1,200" },
      ],
    },
    { currency: "USD", surcharge: "7.50", lineItems: [{ stockItemName: "Mid coats", quantity: 5 }] },
  ],
};

const nativePrint = vi.fn();
const originalPrint = window.print;
const originalFetch = globalThis.fetch;

beforeEach(() => {
  vi.resetModules();
  pdf.saved = [];
  pdf.texts = [];
  pdf.tables = [];
  nativePrint.mockReset();
  window.print = nativePrint;
  globalThis.fetch = vi.fn(async (url: RequestInfo | URL, _init?: RequestInit) => {
    if (String(url) === "/api/containers/12/export") {
      return new Response(JSON.stringify(exportPayload), { status: 200 });
    }
    return new Response("{}", { status: 404 });
  });
});

afterEach(() => {
  window.print = originalPrint;
  globalThis.fetch = originalFetch;
  window.history.replaceState(null, "", "/");
});

async function loadOn(path: string) {
  window.history.replaceState(null, "", path);
  await import("@/lib/containerExportEnhancements");
}

describe("Container Items Excel export", () => {
  it("rewrites the plain export into the supplier document on a container page", async () => {
    await loadOn("/containers/12");
    const { ExcelJS } = await import("@/lib/excelHelper");
    await vi.waitFor(() => expect(ExcelJS.Workbook.name).toBe("ContainerExportWorkbook"));

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Container Items");
    ws.addRow(["CODE", "NAME", "QTY", "RATE", "VALUE"]);
    ws.addRow(["Z1", "Zeta shoes", "3", "10", "30"]);
    ws.addRow(["A1", "alpha bags", "1,200", "0.5", "600"]);
    await wb.xlsx.writeBuffer();

    const values = (r: number) => (ws.getRow(r).values as unknown[]).slice(1);
    expect(values(1)[0]).toBe("SUP-9");
    expect(values(2)[0]).toBe("CONTAINER: MSKU 123/4");
    expect(values(2)[4]).toBe("TRUCK: AB-123");
    expect(values(3)).toEqual(["NO", "CODE", "DESCRIPTION", "Q'TY", "RATE", "TOTAL"]);
    // Sorted case-insensitively by name, thousands separators parsed.
    expect(values(4)).toEqual([1, "A1", "alpha bags", 1200, 0.5, 600]);
    expect(values(5)).toEqual([2, "Z1", "Zeta shoes", 3, 10, 30]);
    expect(ws.getCell("A6").value).toBe("TOTAL");
    expect(ws.getCell("D6").value).toBe(1203);
    expect(ws.getCell("F6").value).toBe(630);
    // Real numeric cells use explicit currency and never a naked decimal separator.
    expect(ws.getCell("D4").numFmt).toBe("#,##0.0##;-#,##0.0##;0.0##");
    expect(ws.getCell("E4").numFmt).toContain('"$"#,##0.00##');
    expect(ws.getCell("F4").numFmt).toContain('"$"#,##0.00');
    expect(ws.getCell("F6").numFmt).toBe(ws.getCell("F4").numFmt);

    expect(ws.getCell("D7").value).toBe("EXTRA CHARGES");
    expect(ws.getCell("D8").value).toBe("FREIGHT");
    expect(ws.getCell("F8").value).toBe(100);
    expect(ws.getCell("D9").value).toBe("SURCHARGE");
    expect(ws.getCell("F9").value).toBe(7.5);
    expect(ws.getCell("D10").value).toBe("FUMIGATION");
    expect(ws.getCell("F10").value).toBe(25);
    expect(ws.getCell("D11").value).toBe("DOCUMENT CHARGES");
    expect(ws.getCell("F11").value).toBe(10);
    expect(ws.getCell("D12").value).toBe("OTHER CHARGES");
    expect(ws.getCell("F12").value).toBe(2.5);
    expect(ws.getCell("D13").value).toBe("DISCOUNT");
    expect(ws.getCell("F13").value).toBe(-5);
    expect(ws.getCell("D14").value).toBe("TOTAL EXTRA CHARGES");
    expect(ws.getCell("F14").value).toBe(140);
    expect(ws.getCell("F14").numFmt).toBe(ws.getCell("F4").numFmt);
    expect(ws.pageSetup.printArea).toBe("A1:F14");
    // Nothing from the raw export survives above or below the rebuilt sheet.
    expect(ws.rowCount).toBe(14);
  });

  it("leaves other sheets and differently-shaped exports alone", async () => {
    await loadOn("/containers/12");
    const { ExcelJS } = await import("@/lib/excelHelper");
    await vi.waitFor(() => expect(ExcelJS.Workbook.name).toBe("ContainerExportWorkbook"));

    const wb = new ExcelJS.Workbook();
    const other = wb.addWorksheet("Container Items");
    other.addRow(["CODE", "NAME", "QTY"]);
    other.addRow(["X", "Thing", 1]);
    await wb.xlsx.writeBuffer();
    expect((other.getRow(1).values as unknown[]).slice(1)).toEqual(["CODE", "NAME", "QTY"]);
  });

  it("still rebuilds the sheet with fallback headings when the export data request fails", async () => {
    globalThis.fetch = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit): Promise<Response> => {
      throw new Error("offline");
    });
    await loadOn("/containers/12");
    const { ExcelJS } = await import("@/lib/excelHelper");
    await vi.waitFor(() => expect(ExcelJS.Workbook.name).toBe("ContainerExportWorkbook"));

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Container Items");
    ws.addRow(["CODE", "NAME", "QTY", "RATE", "VALUE"]);
    ws.addRow(["Z1", "Zeta shoes", "3", "10", "30"]);
    await wb.xlsx.writeBuffer();

    const values = (r: number) => (ws.getRow(r).values as unknown[]).slice(1);
    expect(values(1)[0]).toBe("CONTAINER EXPORT");
    expect(values(2)[0]).toBe("CONTAINER: ");
    expect(values(2)[4]).toBe("TRUCK: ");
    expect(values(3)).toEqual(["NO", "CODE", "DESCRIPTION", "Q'TY", "RATE", "TOTAL"]);
    expect(values(4)).toEqual([1, "Z1", "Zeta shoes", 3, 10, 30]);
    expect(ws.getCell("F4").numFmt).toBe("#,##0.00"); // Unknown currency remains neutral.
  });

  it("installs the export rewrite when the export menu is opened away from a container page", async () => {
    await loadOn("/inventory");
    const { ExcelJS } = await import("@/lib/excelHelper");
    const plainName = ExcelJS.Workbook.name;
    expect(plainName).not.toBe("ContainerExportWorkbook");

    const elsewhere = document.createElement("button");
    const exportMenu = document.createElement("button");
    exportMenu.setAttribute("data-testid", "button-export-dropdown");
    document.body.append(elsewhere, exportMenu);
    try {
      elsewhere.click();
      await Promise.resolve();
      expect(ExcelJS.Workbook.name).toBe(plainName);

      exportMenu.click();
      await vi.waitFor(() => expect(ExcelJS.Workbook.name).toBe("ContainerExportWorkbook"));
    } finally {
      elsewhere.remove();
      exportMenu.remove();
    }
  });
});

describe("Print on a container page", () => {
  it("saves a no-cost PDF with sorted descriptions and a quantity total", async () => {
    await loadOn("/containers/12");
    window.print();

    await vi.waitFor(() =>
      expect(pdf.saved).toEqual([expect.stringMatching(/^container-msku-123-4-no-cost_\d{4}-\d{2}-\d{2}\.pdf$/)])
    );
    expect(nativePrint).not.toHaveBeenCalled();
    const table = pdf.tables[0];
    expect(table.head).toEqual([["NO", "DESCRIPTION", "Q'TY"]]);
    expect(table.body).toEqual([
      [1, "alpha bags", 1200],
      [2, "Mid coats", 5],
      [3, "Zeta shoes", 3],
      ["TOTAL Q'TY", "", 1208],
    ]);
    expect(pdf.texts).toEqual(expect.arrayContaining(["SUP-9", "CONTAINER: MSKU 123/4", "TRUCK: AB-123"]));
  });

  it("saves the same no-cost PDF on a Properties container detail page", async () => {
    await loadOn("/properties/containers/12");
    window.print();

    await vi.waitFor(() => expect(pdf.saved).toHaveLength(1));
    expect(nativePrint).not.toHaveBeenCalled();
    expect(globalThis.fetch).toHaveBeenCalledWith("/api/containers/12/export", expect.any(Object));
    expect(pdf.tables[0].head).toEqual([["NO", "DESCRIPTION", "Q'TY"]]);
    expect(pdf.tables[0].body.at(-1)).toEqual(["TOTAL Q'TY", "", 1208]);
  });

  it("exports by explicit container ID without calling the browser print API", async () => {
    await loadOn("/inventory");
    const { exportNoCostPdf } = await import("@/lib/containerNoCostPdf");
    await exportNoCostPdf("12");
    expect(pdf.saved).toHaveLength(1);
    expect(nativePrint).not.toHaveBeenCalled();
    expect(pdf.tables[0].body.at(-1)).toEqual(["TOTAL Q'TY", "", 1208]);
    await expect(exportNoCostPdf("99")).rejects.toThrow("Could not load container export data");
    expect(pdf.saved).toHaveLength(1);
    expect(nativePrint).not.toHaveBeenCalled();
  });

  it("falls back to the browser print when the export data cannot be loaded", async () => {
    await loadOn("/containers/99");
    window.print();
    await vi.waitFor(() => expect(nativePrint).toHaveBeenCalledTimes(1));
    expect(pdf.saved).toEqual([]);
  });

  it.each(["/inventory", "/properties/containers/12/verification"])(
    "keeps the browser print off container detail pages (%s)",
    async (path) => {
      await loadOn(path);
      window.print();
      expect(nativePrint).toHaveBeenCalledTimes(1);
    }
  );
});

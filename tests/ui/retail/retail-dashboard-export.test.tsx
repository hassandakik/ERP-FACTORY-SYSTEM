/**
 * Retail dashboard exports: the Excel workbook carries every ranking and stock
 * table with the figures on screen (only the workbook writer is mocked), and
 * users without the export permission get no menu.
 */
import { screen, waitFor } from "@testing-library/react";
import { openDashboard } from "./retail-dashboard-page";

const mocks = vi.hoisted(() => ({ exportOperationalWorkbook: vi.fn(async () => undefined) }));
vi.mock("@/lib/operationalExcelExport", () => ({ exportOperationalWorkbook: mocks.exportOperationalWorkbook }));

interface ExportedSheet {
  name: string;
  columns: Array<{ header: string }>;
  rows: Array<Record<string, unknown>>;
}

function exported() {
  const [args] = mocks.exportOperationalWorkbook.mock.calls[0] as unknown as [
    { title: string; fileName: string; sheets: ExportedSheet[] },
  ];
  return {
    ...args,
    sheets: args.sheets.map((sheet) => ({
      name: sheet.name,
      headers: sheet.columns.map((column) => column.header),
      rows: sheet.rows.map((row) => Object.values(row)),
    })),
  };
}

describe("Retail dashboard — export", () => {
  beforeEach(() => mocks.exportOperationalWorkbook.mockClear());

  it("exports every ranking and stock table to one workbook", async () => {
    const page = openDashboard();
    await page.user.click(await screen.findByTestId("button-export-retail-dashboard"));
    await page.user.click(await screen.findByRole("menuitem", { name: "Export Excel" }));
    await waitFor(() => expect(mocks.exportOperationalWorkbook).toHaveBeenCalledTimes(1));
    const workbook = exported();
    expect(workbook.title).toBe("Retail Dashboard");
    expect(workbook.fileName).toMatch(/^retail-dashboard.*\.xlsx$/);
    expect(workbook.sheets).toEqual([
      {
        name: "Best-selling products",
        headers: ["Name", "Qty", "Revenue", "Profit"],
        rows: [
          ["Linen Shirt", 12, 420, 180.5],
          ["Denim Skirt", 4.5, 99.99, -3.2],
        ],
      },
      {
        name: "Best-selling brands",
        headers: ["Name", "Qty", "Revenue", "Profit"],
        rows: [["Zara", 16, 519.99, 177.3]],
      },
      { name: "Best-selling sizes", headers: ["Name", "Qty", "Revenue"], rows: [["M", 10, 300]] },
      { name: "Sales by location", headers: ["Name", "Qty", "Revenue", "Profit"], rows: [] },
      {
        name: "Low-stock items",
        headers: ["Product", "Code", "Color", "Size", "Location", "Qty", "Low at"],
        rows: [["Linen Shirt", "LS-1", "Blue", "M", "Downtown Store", 1, 3]],
      },
      {
        name: "Out-of-stock products",
        headers: ["Product", "Code", "Color", "Size", "Qty"],
        rows: [["Denim Skirt", "ZR-0002", null, null, 0]],
      },
      {
        name: "Slow-moving inventory",
        headers: ["Product", "Code", "Color", "Size", "Qty", "Last sale"],
        rows: [
          ["Silk Scarf", "SS-1", "Red", "One Size", 7, "Never"],
          ["Wool Coat", "WC-1", "Grey", "L", 2, new Date("2026-08-15T12:00:00Z").toLocaleDateString()],
        ],
      },
    ]);
  });

  it("hides the export menu from users without the Excel export permission", async () => {
    openDashboard({ role: "Normal User", permissions: { exp_excel: false } });
    await screen.findByText("12,345.60");
    expect(screen.queryByTestId("button-export-retail-dashboard")).toBeNull();
  });
});

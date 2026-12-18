import { defined } from "@shared/defined";
import { render as rtlRender, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const canState = vi.hoisted(() => ({ allowed: true }));
const exportOperationalWorkbook = vi.hoisted(() => vi.fn().mockResolvedValue([]));
const toast = vi.hoisted(() => vi.fn());

const decideLegacyCan = vi.hoisted(() =>
  vi.fn(() => ({ allowed: canState.allowed, pending: false, reason: "allowed_by_legacy" }))
);
vi.mock("@/hooks/useCan", () => ({ decideLegacyCan }));
vi.mock("@/contexts/CompanyContext", () => ({
  useOptionalCompany: () => ({ selectedCompany: { id: 7, role: "Admin" } }),
}));
vi.mock("@/lib/operationalExcelExport", () => ({ exportOperationalWorkbook }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";

import { RowsExportMenu } from "./RowsExportMenu";

function render(ui: ReactElement) {
  return rtlRender(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
}

type Row = { code: string; qty: string | number; note?: string | null };

const columns = [
  { header: "Code", value: (row: Row) => row.code },
  { header: "Quantity", value: (row: Row) => row.qty, type: "number" as const },
  { header: "Note", value: (row: Row) => row.note },
];

async function chooseExcel() {
  const user = userEvent.setup();
  await user.click(screen.getByTestId("button-export-menu"));
  await user.click(await screen.findByTestId("export-option-excel"));
}

describe("RowsExportMenu", () => {
  beforeEach(() => {
    canState.allowed = true;
    exportOperationalWorkbook.mockClear();
    exportOperationalWorkbook.mockResolvedValue([]);
    toast.mockClear();
  });

  it("is hidden for users who may not export Excel and checks the page's resource", () => {
    canState.allowed = false;
    render(<RowsExportMenu title="Stock Transfers" rows={[]} columns={columns} resource="erp.stock_transfers" />);
    expect(screen.queryByTestId("button-export-menu")).not.toBeInTheDocument();
    expect(decideLegacyCan).toHaveBeenCalledWith(
      expect.objectContaining({
        companyId: 7,
        role: "Admin",
        resource: "erp.stock_transfers",
        action: "export",
        legacyAllowed: true,
        featureKey: "exp_excel",
      })
    );
  });

  it("is disabled when the page shows no rows", () => {
    render(<RowsExportMenu title="Stock Transfers" rows={[]} columns={columns} resource="erp.stock_transfers" />);
    expect(screen.getByTestId("button-export-menu")).toBeDisabled();
  });

  it("writes exactly the given rows and columns, with numeric cells and a dated file name", async () => {
    const rows: Row[] = [
      { code: "A-1", qty: "12.5", note: "first" },
      { code: "B-2", qty: 3, note: null },
    ];
    render(
      <RowsExportMenu
        title="Stock Transfers"
        rows={rows}
        columns={columns}
        resource="erp.stock_transfers"
        period={{ from: "2026-11-01", to: "2026-11-17" }}
        filters={[{ label: "Location", value: "Main" }]}
      />
    );
    await chooseExcel();
    await waitFor(() => expect(exportOperationalWorkbook).toHaveBeenCalledTimes(1));
    const input = exportOperationalWorkbook.mock.calls[0][0];
    expect(input.fileName).toBe("stock-transfers_2026-11-01_2026-11-17.xlsx");
    expect(input.filters).toEqual([{ label: "Location", value: "Main" }]);
    expect(input.sheets).toHaveLength(1);
    expect(input.sheets[0].columns.map((column: { header: string }) => column.header)).toEqual([
      "Code",
      "Quantity",
      "Note",
    ]);
    expect(input.sheets[0].rows).toEqual([
      { c0: "A-1", c1: 12.5, c2: "first" },
      { c0: "B-2", c1: 3, c2: null },
    ]);
  });

  it("shows the standard failure toast when the workbook cannot be built", async () => {
    exportOperationalWorkbook.mockRejectedValueOnce(new Error("boom"));
    render(
      <RowsExportMenu title="Bale Ledger" rows={[{ code: "X", qty: 1 }]} columns={columns} resource="erp.inventory" />
    );
    await chooseExcel();
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Export failed", description: "boom" }))
    );
  });
});

describe("buildRowsExportSheet", () => {
  it("produces a sheet the universal Excel engine accepts, with blanks, numeric text and a total row", async () => {
    const { buildRowsExportSheet } = await import("./RowsExportMenu");
    const { buildUniversalExcelWorkbook } = await import("@shared/universal-excel/engine");
    const sheet = buildRowsExportSheet<Row>({
      name: "Stock",
      rows: [
        { code: "A-1", qty: "1234.5", note: "=SUM(A1)" },
        { code: "B-2", qty: "—", note: undefined },
      ],
      columns,
      footer: ["Total", 1234.5, null],
    });
    expect(sheet.rows[1]).toEqual({ c0: "B-2", c1: null, c2: null });
    expect(sheet.footer).toEqual({ c0: "Total", c1: 1234.5, c2: null });
    const { results } = buildUniversalExcelWorkbook({
      schemaVersion: 1,
      title: "Stock",
      mode: "report",
      sheets: [{ kind: "table", strictColumns: true, ...sheet }],
    });
    expect(results).toHaveLength(1);
  });
});

describe("semantic export columns", () => {
  it("propagates currencies, count, weight and precision through detail and total rows", async () => {
    const { buildRowsExportSheet } = await import("./RowsExportMenu");
    const { buildUniversalExcelWorkbook } = await import("@shared/universal-excel/engine");
    const sheet = buildRowsExportSheet({
      name: "Typed",
      rows: [{ code: "001278", qty: 650, kg: 600, amount: 125.25, currency: "EUR" }],
      columns: [
        { header: "Code", type: "text", value: (row) => row.code },
        { header: "Count", type: "count", value: (row) => row.qty },
        { header: "Weight", type: "weight", value: (row) => row.kg },
        {
          header: "Amount",
          type: "money",
          value: (row) => row.amount,
          currency: (row) => row.currency,
          footerCurrencyCode: "EUR",
        },
      ],
      footer: ["Total", 650, 600, 125.25],
    });
    const { workbook } = buildUniversalExcelWorkbook({
      schemaVersion: 1,
      title: "Typed",
      mode: "report",
      sheets: [{ kind: "table", ...sheet }],
    });
    const ws = defined(workbook.getWorksheet("Typed"), "Typed worksheet");
    expect(ws.getCell("A6").value).toBe("001278");
    expect(ws.getCell("B6").numFmt).toBe("#,##0;-#,##0;0");
    expect(ws.getCell("C6").numFmt).toContain("0.0##");
    expect(ws.getCell("D6").numFmt).toContain('"€"');
    expect(ws.getCell("D7").numFmt).toBe(ws.getCell("D6").numFmt);
    expect(ws.getCell("D7").value).toBe(125.25);
  });

  it("preserves a properly grouped legacy numeric value and rejects malformed prefixes", async () => {
    const { buildRowsExportSheet } = await import("./RowsExportMenu");
    const sheet = buildRowsExportSheet<Row>({ name: "Grouped", rows: [{ code: "001278", qty: "1,250.50" }], columns });
    expect(sheet.rows[0].c1).toBe(1250.5);
    expect(() => buildRowsExportSheet<Row>({ name: "Bad", rows: [{ code: "X", qty: "12USD" }], columns })).toThrow(
      /Invalid numeric Excel export value/
    );
  });

  it("fails explicitly on malformed typed values instead of silently truncating them", async () => {
    const { buildRowsExportSheet } = await import("./RowsExportMenu");
    expect(() =>
      buildRowsExportSheet({
        name: "Invalid",
        rows: [{ amount: "125USD" }],
        columns: [{ header: "Amount", type: "money", value: (row) => row.amount }],
      })
    ).toThrow(/Invalid numeric Excel export value/);
  });
});

describe("excelSheetName", () => {
  it("makes labels with characters Excel forbids into valid, unique worksheet names", async () => {
    const { excelSheetName } = await import("./RowsExportMenu");
    const { assertSheetName } = await import("@shared/universal-excel/engineAsCell");
    const used = new Set<string>();
    const names = [
      "Items - Average Profit / Bale",
      "Q1: [draft] *final*?",
      "'Quoted'",
      "A very long worksheet title that runs past the limit",
      "A very long worksheet title that runs past the limit",
      "",
    ].map((name) => excelSheetName(name, used));

    expect(names[0]).toBe("Items - Average Profit - Bale");
    expect(names[2]).toBe("Quoted");
    expect(names[3]).toHaveLength(31);
    expect(names[4]).toMatch(/ \(2\)$/);
    expect(names[5]).toBe("Sheet");
    const seen = new Set<string>();
    for (const name of names) expect(() => assertSheetName(name, seen)).not.toThrow();
  });
});

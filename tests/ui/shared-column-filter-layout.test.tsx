import { screen, within } from "@testing-library/react";
import { DataTable } from "@/components/ui/data-table";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { StockReportColumnControls, useStockReportColumnMenus } from "@/pages/stock-ledger/stockReportColumnMenus";
import { renderPage } from "./pageHarness";
import { emulateViewport } from "./viewport";

const rows = [
  { id: 1, name: "Cotton" },
  { id: 2, name: "Wool" },
];
const columns = defineLoadedTableColumns(
  ["name"] as const,
  { name: "Item" },
  { name: "text" },
  { name: (row: (typeof rows)[number]) => row.name }
);

function LegacyReport() {
  const rules = useToolbarColumnRules(rows, columns, "company-1", "legacy-report", "Report column filters");
  return (
    <>
      {rules.controls}
      <DataTable
        columns={[{ id: "name", header: "Item", cell: (row) => row.name }]}
        rows={rules.filteredRows}
        rowKey={(row) => row.id}
      />
    </>
  );
}

function StockReport({ legacy }: { legacy: boolean }) {
  const menus = useStockReportColumnMenus(
    rows,
    [{ id: "name", label: "Item", kind: "text", value: (row) => row.name }],
    "company-1",
    "stock-report"
  );
  return (
    <>
      <StockReportColumnControls menus={menus} allSurfaces={legacy} />
      <DataTable
        columns={[
          { id: "id", header: "Reference", cell: (row) => row.id },
          {
            id: "name",
            header: legacy ? "Item" : menus.render("name", "desktop"),
            cell: (row) => row.name,
          },
        ]}
        rows={menus.filteredRows}
        rowKey={(row) => row.id}
      />
    </>
  );
}

describe("Shared column filter layout", () => {
  it("shows a compact disclosure on a toolbar report and retains rules and reset after closing it", async () => {
    const page = renderPage(<LegacyReport />);
    const toggle = screen.getByTestId("legacy-report-filters-toggle");
    const disclosure = toggle.closest("details");
    expect(disclosure).not.toHaveAttribute("open");
    expect(screen.getByTestId("legacy-report-desktop-name")).not.toBeVisible();
    expect(screen.getByRole("columnheader", { name: "Item" })).toBeVisible();

    await page.user.click(toggle);
    expect(disclosure).toHaveAttribute("open");
    await page.user.click(screen.getByTestId("legacy-report-desktop-name"));
    const filter = await screen.findByRole("dialog", { name: "Item column filter" });
    await page.user.click(within(filter).getByRole("button", { name: "Deselect all" }));
    await page.user.click(within(filter).getByRole("checkbox", { name: "Cotton" }));
    await page.user.click(within(filter).getByRole("button", { name: "Apply" }));
    await page.user.click(toggle);
    expect(disclosure).not.toHaveAttribute("open");
    expect(screen.queryByText("Wool")).toBeNull();
    await page.user.click(within(screen.getByTestId("legacy-report-filtered")).getByRole("button"));
    expect(screen.getByText("Wool")).toBeInTheDocument();
  });

  it("uses the same compact control for stock-report toolbars", async () => {
    const page = renderPage(<StockReport legacy />);
    const toggle = screen.getByTestId("stock-report-filters-toggle");
    expect(toggle.closest("details")).not.toHaveAttribute("open");
    await page.user.click(toggle);
    expect(screen.getByTestId("stock-report-desktop-name")).toBeVisible();
  });

  it("keeps one phone menu and renders plain card labels, including landscape phones", async () => {
    emulateViewport(852, 393);
    renderPage(<StockReport legacy={false} />);
    expect(screen.getByTestId("stock-report-mobile-name")).toBeInTheDocument();
    expect(screen.queryByTestId("stock-report-desktop-name")).toBeNull();
    expect(screen.getAllByText("Cotton")).toHaveLength(1);
    expect(screen.getAllByText("Wool")).toHaveLength(1);
    expect(screen.getAllByText("Item").length).toBeGreaterThanOrEqual(2);
  });
});

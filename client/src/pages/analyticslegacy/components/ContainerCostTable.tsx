// Desktop table of the Container Report cost summary.
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { TableCell, TableRow } from "@/components/ui/table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { analyticsCatalog } from "@/i18n/catalog/analytics";
import type { ReportContainer } from "../types";
import type { AnalyticsLegacyState } from "../useAnalyticsLegacy";
import { CostBreakdownButton } from "./ContainerCostBreakdown";
import type { CostRow } from "./ContainerReportCostSummary";
import type { useContainerCostReportRows } from "./useContainerCostReportRows";

const amountOf = (value: string | null | undefined) => parseFloat(value || "0");
const isSubtotal = (row: CostRow) => row.kind === "subtotal";

type RenderFilter = ReturnType<typeof useContainerCostReportRows>["renderFilter"];

/** What a container is; the subtotal rows have no such cell. */
const textColumn = (
  id: Parameters<RenderFilter>[0],
  renderFilter: RenderFilter,
  valueOf: (container: ReportContainer) => React.ReactNode
): DataTableColumn<CostRow> => ({
  id,
  header: "",
  headerMenu: renderFilter(id, "desktop"),
  colSpan: (line) => (isSubtotal(line) ? 0 : 1),
  className: "text-sm",
  cell: (row) => row.kind === "container" && valueOf(row.container),
});

const moneyColumn = (
  id: string,
  header: string,
  cell: (row: CostRow) => React.ReactNode
): DataTableColumn<CostRow> => ({ id, header, numeric: true, className: "font-mono text-sm", cell });

/** Containers with their costs, each supplier closed by a subtotal and the report by its totals. */
export function ContainerCostTable({
  rows,
  isAllCompanies,
  getDate,
  formatAmount,
  renderFilter,
  totals,
}: {
  rows: CostRow[];
  isAllCompanies: boolean;
  getDate: (container: ReportContainer) => string;
  formatAmount: AnalyticsLegacyState["formatAmount"];
  renderFilter: ReturnType<typeof useContainerCostReportRows>["renderFilter"];
  totals: { count: number; grandTotal: number; offloadingCharges: number; totalCost: number };
}) {
  const { t, tNode } = useModuleTranslation(analyticsCatalog);
  const labelSpan = isAllCompanies ? 5 : 4;
  return (
    <DataTable
      rows={rows}
      rowKey={(row) => (row.kind === "container" ? row.container.id : "subtotal-" + row.group.supplierId)}
      chunked
      mobileLayout="scroll"
      rowProps={(row) => ({ className: row.kind === "subtotal" ? "bg-muted/40 font-semibold" : undefined })}
      footerRows={
        <TableRow className="font-bold border-t-2">
          <TableCell colSpan={labelSpan}>{tNode("analytics.totalsContainers", { count: totals.count })}</TableCell>
          <TableCell className="text-end font-mono">{formatAmount(totals.grandTotal)}</TableCell>
          <TableCell className="text-end font-mono">{formatAmount(totals.offloadingCharges)}</TableCell>
          <TableCell className="text-end font-mono">{formatAmount(totals.totalCost)}</TableCell>
        </TableRow>
      }
      columns={[
        {
          id: "container",
          header: "",
          headerMenu: renderFilter("container", "desktop"),
          cellProps: (row) => (row.kind === "subtotal" ? { colSpan: labelSpan } : {}),
          className: (row) => (row.kind === "container" ? "font-mono text-sm" : "text-sm"),
          cell: (row) =>
            row.kind === "container"
              ? row.container.containerNumber
              : tNode("analytics.containers", {
                  count: row.group.containers.length,
                  supplierName: row.group.supplierName,
                }),
        },
        textColumn("supplier", renderFilter, (container) => container.supplierName),
        isAllCompanies && textColumn("company", renderFilter, (container) => container.companyName),
        textColumn("status", renderFilter, (container) => container.status),
        textColumn("date", renderFilter, (container) => getDate(container)),
        moneyColumn("grandTotal", t("analytics.grandTotal"), (row) =>
          formatAmount(row.kind === "container" ? amountOf(row.container.grandTotal) : row.group.grandTotal)
        ),
        moneyColumn("offloading", t("analytics.offloadingExtras"), (row) =>
          formatAmount(
            row.kind === "container" ? amountOf(row.container.offloadingCharges) : row.group.offloadingCharges
          )
        ),
        moneyColumn("totalCost", t("analytics.totalContainerCostLabel"), (row) =>
          row.kind === "container" ? (
            <CostBreakdownButton container={row.container} formatAmount={formatAmount} />
          ) : (
            formatAmount(row.group.totalContainerCost)
          )
        ),
      ]}
    />
  );
}

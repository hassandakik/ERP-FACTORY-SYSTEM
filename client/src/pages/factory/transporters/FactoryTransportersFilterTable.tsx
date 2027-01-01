import { formatUsdOrZero } from "@/lib/moneyDisplay";
import type { ReactNode } from "react";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import {
  transporterFields,
  transporterLabels,
  type TransporterDirectoryRow,
  type TransporterField,
} from "./factoryTransporterFilterModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";
import { PhoneFilterRow } from "@/components/ui/phone-filter-row";
import { sumRows } from "@/lib/sumRows";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";

export function FactoryTransportersFilterTable({
  rows,
  renderFilter,
  onSelect,
}: {
  rows: readonly TransporterDirectoryRow[];
  renderFilter: (field: TransporterField, surface: "desktop" | "mobile") => ReactNode;
  onSelect: (id: number) => void;
}) {
  const { t: mt } = useModuleTranslation(factoryLoadingCatalog);
  const phone = useErpPhoneLayout();
  const heading = (field: TransporterField) => ({
    id: field,
    header: transporterLabels[field],
    headerMenu: renderFilter(field, "desktop"),
    headerClassName: "px-4 py-3",
  });
  const amount = (field: AmountField, className: (row: TransporterDirectoryRow) => string) => ({
    ...heading(field),
    numeric: true,
    className: (row: TransporterDirectoryRow) => `px-4 py-3 text-sm ${className(row)}`,
    cell: (row: TransporterDirectoryRow) => formatUsdOrZero(row[field]),
    total: (listed: readonly TransporterDirectoryRow[]) => formatUsdOrZero(sumRows(listed, (row) => row[field])),
    footerClassName: "px-4 py-3",
  });
  const columns: DataTableColumn<TransporterDirectoryRow>[] = [
    {
      ...heading("name"),
      phone: "title",
      className: "px-4 py-3 text-sm font-semibold [overflow-wrap:anywhere]",
      cell: (row) => row.name,
    },
    {
      ...heading("phone"),
      phone: "wide",
      className: "px-4 py-3 text-sm text-muted-foreground [overflow-wrap:anywhere]",
      cell: (row) => row.phone || "—",
    },
    amount("totalCharged", () => ""),
    amount("totalPaid", (row) => (row.totalPaid > 0 ? "text-success-soft-foreground" : "")),
    amount("outstanding", (row) => `font-medium ${outstandingTone(row.outstanding)}`),
  ];
  return (
    <>
      {phone && <TransporterColumnFiltersSection renderFilter={renderFilter} />}
      <section aria-label={mt("factory-loading.transporterDirectory")} className="min-w-0">
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(row) => row.id}
          rowProps={(row) => ({ className: "hover-elevate", "data-testid": `row-transporter-${row.id}` })}
          onRowClick={(row) => onSelect(row.id)}
          emptyMessage={mt("factory-loading.noTransportersMatchThese")}
        />
      </section>
    </>
  );
}

type AmountField = "totalCharged" | "totalPaid" | "outstanding";

function outstandingTone(outstanding: number) {
  if (outstanding > 0) return "text-destructive-soft-foreground";
  return outstanding < 0 ? "text-success-soft-foreground" : "";
}

function TransporterColumnFiltersSection({
  renderFilter,
}: {
  renderFilter: (field: TransporterField, surface: "desktop" | "mobile") => ReactNode;
}) {
  const { t: mt } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <PhoneFilterRow
      className="min-w-0 gap-2 border-b bg-muted/20 p-3"
      role="region"
      aria-label={mt("factory-loading.transporterColumnFilters")}
    >
      {transporterFields.map((field) => (
        <span key={field}>{renderFilter(field, "mobile")}</span>
      ))}
    </PhoneFilterRow>
  );
}

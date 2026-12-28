import { useMemo, useState } from "react";
import { PaginationBar } from "@/components/PaginationBar";
import { useClientTablePagination } from "@/hooks/use-client-table-pagination";
import { useFormatters } from "@/lib/format";
import { useQueries } from "@tanstack/react-query";
import { searchAny } from "@shared/searchNormalization";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import type { Company } from "@/contexts/CompanyContext";
import { fetchCompanyStock, LOCATION_INVENTORY_PATHS, type StockSlice } from "@/lib/api/locationInventoryReads";
import { companyStockRows } from "./companyStockRows";

export function CompanyStockComparison({ companies, activeId }: { companies: Company[]; activeId: number }) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const results = useQueries({
    queries: companies.map((company) => ({
      queryKey: [LOCATION_INVENTORY_PATHS.inventory, activeId, "company-stock", company.id, company.role],
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchCompanyStock(company.id, signal),
      retry: false,
      gcTime: 0,
      staleTime: 30000,
    })),
  });
  const failed = companies.filter((_, i) => results[i].isError);
  const slices = results.flatMap((result) => (result.data && !result.isError ? [result.data] : []));
  if (results.some((result) => result.isPending))
    return <p role="status">{t("location-inventory.loadingInventory")}</p>;
  return (
    <>
      {failed.length > 0 && (
        <div role="alert" className="mb-3 text-destructive">
          {t("location-inventory.companyUnavailable", { names: failed.map((c) => c.name).join(", ") })}
          <Button variant="outline" onClick={() => results.filter((r) => r.isError).forEach((r) => void r.refetch())}>
            {t("location-inventory.retry")}
          </Button>
        </div>
      )}
      {slices.length > 0 && <StockMatrix companies={companies} slices={slices} complete={!failed.length} />}
    </>
  );
}

function StockMatrix({
  companies,
  slices,
  complete,
}: {
  companies: Company[];
  slices: StockSlice[];
  complete: boolean;
}) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const [search, setSearch] = useState("");
  const [location, setLocation] = useState("");
  const [zeros, setZeros] = useState(false);
  const rows = useMemo(() => companyStockRows(slices), [slices]);
  const columns = slices.flatMap((slice) =>
    slice.columns.map((col) => ({
      key: slice.companyId + "/" + col.id,
      company: companies.find((c) => c.id === slice.companyId)?.name,
      name: col.name,
    }))
  );
  const visible = columns.filter((c) => !location || c.key === location);
  const filtered = rows.filter(
    (row) =>
      (!search || searchAny(search, row.code, ...row.names)) &&
      (zeros || visible.some((c) => row.quantities.get(c.key)))
  );
  return (
    <div className="min-w-0 rounded-lg border">
      <div className="flex flex-wrap items-center gap-3 p-3">
        <input
          className="min-w-0 flex-1 rounded-md border bg-background p-2"
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label={t("location-inventory.searchItemsByName2")}
          placeholder={t("location-inventory.searchItemsByName2")}
        />
        <select
          className="max-w-full rounded-md border bg-background p-2"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          aria-label={t("location-inventory.locations")}
        >
          <option value="">{t("location-inventory.allLocations")}</option>
          {columns.map((c) => (
            <option key={c.key} value={c.key}>
              {c.company} · {c.name}
            </option>
          ))}
        </select>
        <Button variant="outline" onClick={() => setZeros(!zeros)}>
          {zeros ? t("location-inventory.hide0Stock") : t("location-inventory.show0Stock")}
        </Button>
        <span>{t("location-inventory.totalItems", { count: filtered.length })}</span>
      </div>
      <QuantityTable
        filtered={filtered}
        visible={visible}
        complete={complete}
        resetKey={JSON.stringify([search, location, zeros])}
      />
    </div>
  );
}

interface QuantityTableProps {
  filtered: ReturnType<typeof companyStockRows>;
  visible: { key: string; company?: string; name: string }[];
  complete: boolean;
  resetKey: string;
}

function QuantityTable({ filtered, visible, complete, resetKey }: QuantityTableProps) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const paging = useClientTablePagination(filtered.length, 50, resetKey);
  return (
    <div className="max-h-[65vh] overflow-auto">
      <QuantityRows rows={paging.paginate(filtered)} visible={visible} complete={complete} />
      <PaginationBar
        page={paging.page}
        pageSize={paging.pageSize}
        totalPages={paging.totalPages}
        total={filtered.length}
        onPageChange={paging.setPage}
        noun={t("location-inventory.items")}
      />
    </div>
  );
}

function QuantityRows({
  rows,
  visible,
  complete,
}: Omit<QuantityTableProps, "filtered" | "resetKey"> & { rows: QuantityTableProps["filtered"] }) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const { formatNumber } = useFormatters();
  type Row = QuantityTableProps["filtered"][number];
  const show = (value: number | undefined) => formatNumber(value, { maximumFractionDigits: 3, placeholder: "—" });
  const columns: DataTableColumn<Row>[] = [
    {
      id: "item",
      header: t("location-inventory.itemName"),
      rowHeader: true,
      className: "max-w-[46vw] font-medium",
      cell: (row) => (
        <>
          <span className="block text-xs text-muted-foreground">
            {row.code} {row.unit}
          </span>
          {[...row.names].join(" / ")}
        </>
      ),
    },
    ...visible.map((c) => ({
      id: c.key,
      header: (
        <>
          <span className="block text-xs text-muted-foreground">{c.company}</span>
          {c.name}
        </>
      ),
      label: [c.company, c.name].filter(Boolean).join(" "),
      numeric: true,
      cell: (row: Row) => show(row.quantities.get(c.key)),
    })),
  ];
  if (complete) {
    columns.push({
      id: "total",
      header: t("location-inventory.total"),
      numeric: true,
      className: "font-semibold",
      cell: (row) => show(visible.reduce((sum, c) => sum + (row.quantities.get(c.key) ?? 0), 0)),
    });
  }
  return (
    <DataTable
      columns={columns}
      rows={rows}
      rowKey={(row) => row.key}
      mobileLayout="scroll"
      stickyFirstColumn
      emptyMessage={t("location-inventory.noItemsMatchThese")}
    />
  );
}

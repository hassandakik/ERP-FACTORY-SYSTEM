import { useMemo, useState } from "react";
import { PaginationBar } from "@/components/PaginationBar";
import { useClientTablePagination } from "@/hooks/use-client-table-pagination";
import { useFormatters } from "@/lib/format";
import { useQueries } from "@tanstack/react-query";
import { searchAny } from "@shared/searchNormalization";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";
import { Button } from "@/components/ui/button";
import { DataTable, type DataTableColumnInput } from "@/components/ui/data-table";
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

type StockRow = ReturnType<typeof companyStockRows>[number];

interface QuantityTableProps {
  filtered: StockRow[];
  visible: { key: string; company?: string; name: string }[];
  complete: boolean;
  resetKey: string;
}

/** Quantities per location, with a total only when every company answered. */
function quantityColumns(
  { visible, complete }: Pick<QuantityTableProps, "visible" | "complete">,
  labels: { item: string; total: string },
  formatNumber: ReturnType<typeof useFormatters>["formatNumber"]
): DataTableColumnInput<StockRow>[] {
  return [
    {
      id: "item",
      header: labels.item,
      rowHeader: true,
      className: "max-w-[46vw]",
      cell: (row) => (
        <>
          <span className="block text-xs text-muted-foreground">
            {row.code} {row.unit}
          </span>
          {[...row.names].join(" / ")}
        </>
      ),
    },
    ...visible.map((column) => ({
      id: column.key,
      header: (
        <>
          <span className="block text-xs text-muted-foreground">{column.company}</span>
          {column.name}
        </>
      ),
      numeric: true,
      cell: (row: StockRow) =>
        formatNumber(row.quantities.get(column.key), { maximumFractionDigits: 3, placeholder: "—" }),
    })),
    complete && {
      id: "total",
      header: labels.total,
      numeric: true,
      className: "font-semibold",
      cell: (row) =>
        formatNumber(
          visible.reduce((sum, column) => sum + (row.quantities.get(column.key) ?? 0), 0),
          { maximumFractionDigits: 3 }
        ),
    },
  ];
}

function QuantityTable({ filtered, visible, complete, resetKey }: QuantityTableProps) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const { formatNumber } = useFormatters();
  const paging = useClientTablePagination(filtered.length, 50, resetKey);
  const labels = { item: t("location-inventory.itemName"), total: t("location-inventory.total") };
  return (
    <>
      <DataTable
        columns={quantityColumns({ visible, complete }, labels, formatNumber)}
        rows={paging.paginate(filtered)}
        rowKey={(row) => row.key}
        emptyMessage={t("location-inventory.noItemsMatchThese")}
        mobileLayout="scroll"
        maxHeight="65vh"
        stickyFirstColumn
      />
      <PaginationBar
        page={paging.page}
        pageSize={paging.pageSize}
        totalPages={paging.totalPages}
        total={filtered.length}
        onPageChange={paging.setPage}
        noun={t("location-inventory.items")}
      />
    </>
  );
}

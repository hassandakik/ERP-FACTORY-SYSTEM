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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ChevronDown } from "lucide-react";
import { companyStockGroups, companyStockRows } from "./companyStockRows";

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
  const [groups, setGroups] = useState<string[]>([]);
  const options = useMemo(() => companyStockGroups(slices), [slices]);
  const rows = useMemo(() => companyStockRows(slices, groups), [slices, groups]);
  const columns = slices.flatMap((slice) =>
    slice.columns.map((col) => ({
      key: slice.companyId + "/" + col.id,
      company: companies.find((c) => c.id === slice.companyId)?.name,
      name: col.name,
    })),
  );
  const visible = columns.filter((c) => !location || c.key === location);
  const filtered = rows.filter(
    (row) =>
      (!search || searchAny(search, row.code, ...row.names)) &&
      (zeros || visible.some((c) => row.quantities.get(c.key))),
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
        <GroupPicker options={options} selected={groups} onChange={setGroups} />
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
        resetKey={JSON.stringify([search, location, zeros, groups])}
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

function GroupPicker({
  options,
  selected,
  onChange,
}: {
  options: ReturnType<typeof companyStockGroups>;
  selected: string[];
  onChange: (groups: string[]) => void;
}) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const [query, setQuery] = useState("");
  const label = (key: string) =>
    key ? (options.find(([id]) => id === key)?.[1] ?? key) : t("location-inventory.unassigned");
  return (
    <Popover
      onOpenChange={(open) => {
        if (!open) setQuery("");
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="w-full sm:w-52 justify-between font-normal"
          aria-label={t("location-inventory.stockGroups")}
          data-testid="company-stock-groups"
        >
          <span className="truncate">
            {selected.length === 0
              ? t("location-inventory.allStockGroups2")
              : selected.length === 1
                ? label(selected[0])
                : `${t("location-inventory.stockGroups")} (${selected.length})`}
          </span>
          <ChevronDown className="h-4 w-4 shrink-0" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 max-w-[90vw] p-2">
        <input
          type="search"
          className="w-full rounded-md border bg-background p-2"
          value={query}
          aria-label={t("location-inventory.searchGroups")}
          placeholder={t("location-inventory.searchGroups")}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="my-2 max-h-60 overflow-y-auto">
          {options.map(([key, name]) => {
            const title = name || t("location-inventory.unassigned");
            if (query && !searchAny(query, title)) return null;
            return (
              <label key={key} className="flex cursor-pointer items-center gap-2 rounded-md p-2 hover:bg-muted">
                <input
                  type="checkbox"
                  checked={selected.includes(key)}
                  onChange={(event) =>
                    onChange(event.target.checked ? [...selected, key] : selected.filter((id) => id !== key))
                  }
                />
                {title}
              </label>
            );
          })}
        </div>
        <Button
          type="button"
          variant="ghost"
          className="w-full"
          disabled={!selected.length}
          onClick={() => {
            onChange([]);
            setQuery("");
          }}
        >
          {t("location-inventory.clear")}
        </Button>
      </PopoverContent>
    </Popover>
  );
}

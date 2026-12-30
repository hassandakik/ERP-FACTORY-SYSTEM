import { Fragment, useMemo, useState } from "react";
import Decimal from "decimal.js";
import { PaginationBar } from "@/components/PaginationBar";
import { useClientTablePagination } from "@/hooks/use-client-table-pagination";
import { useFormatters } from "@/lib/format";
import { useQueries } from "@tanstack/react-query";
import { searchAny } from "@shared/searchNormalization";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";
import { Card } from "@/components/ui/card";
import { SearchField } from "@/components/ui/search-field";
import { EmptyState } from "@/components/ui/empty-state";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

import {
  StockFilterBar,
  StockLocationPicker,
  StockStats,
  StockGroupHeading,
  ZeroStockToggle,
  stockTableClass,
  stockHeaderClass,
  stockHeaderRowClass,
  stockNameHeaderClass,
  stockNumberHeaderClass,
  stockNameCellClass,
  stockQuantityCellClass,
  stockFooterClass,
} from "./stockViewPresentation";
import { Button } from "@/components/ui/button";
import type { Company } from "@/contexts/CompanyContext";
import { fetchCompanyStock, LOCATION_INVENTORY_PATHS, type StockSlice } from "@/lib/api/locationInventoryReads";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ChevronDown, Package } from "lucide-react";
import {
  companyStockGroups,
  companyStockRows,
  companyStockValue,
  sumCompanyStockValues,
  companyStockAverageCost,
} from "./companyStockRows";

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
  const { formatMoney } = useFormatters();
  const currency = slices[0]?.costCurrency;
  // Never add book values denominated in different base currencies.
  const canViewCosts =
    complete &&
    slices.length === companies.length &&
    !!currency &&
    slices.every((slice) => slice.canViewCosts === true && slice.costCurrency === currency);
  const showMoney = (value: Decimal) =>
    formatMoney(value.toFixed(2, Decimal.ROUND_HALF_UP), {
      currency: currency ?? "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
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
  const locationKeys = visible.map((column) => column.key);
  const filteredValue = canViewCosts ? sumCompanyStockValues(filtered, locationKeys) : undefined;
  const groupLabels = new Map(options);
  const groupName = (row: (typeof rows)[number]) =>
    [...row.groupKeys]
      .sort()
      .map((key) => groupLabels.get(key) || t("location-inventory.unassigned"))
      .join(" / ");
  // A code/unit row can belong to multiple groups. Keep it together exactly once.
  const grouped = new Map<string, { label: string; rows: typeof rows }>();
  for (const row of filtered) {
    const key = JSON.stringify([...row.groupKeys].sort());
    const entry = grouped.get(key) ?? { label: groupName(row), rows: [] };
    entry.rows.push(row);
    grouped.set(key, entry);
  }
  const sections = [...grouped.entries()].sort(([, a], [, b]) => a.label.localeCompare(b.label));
  const displayName = (row: (typeof rows)[number]) => [...row.names].join(" / ");
  const ordered = sections.flatMap(([key, section]) =>
    [...section.rows].sort((a, b) => displayName(a).localeCompare(displayName(b))).map((row) => ({ row, key })),
  );
  return (
    <div className="space-y-4 min-w-0">
      {filtered.length > 0 && (
        <StockStats itemCount={filtered.length} locationCount={visible.length}>
          {filteredValue !== undefined && (
            <div className="flex items-center gap-2 bg-primary/10 rounded-lg px-3 py-2">
              <span className="text-sm font-semibold font-mono text-primary">{showMoney(filteredValue)}</span>
              <span className="text-xs text-muted-foreground">{t("location-inventory.totalValue")}</span>
            </div>
          )}
        </StockStats>
      )}
      <Card className="w-full min-w-0">
        <StockFilterBar>
          <SearchField
            placeholder={t("location-inventory.searchItemsByName2")}
            value={search}
            onValueChange={setSearch}
            wrapperClassName="flex-1 min-w-48"
            data-testid="input-company-stock-search"
          />
          <GroupPicker options={options} selected={groups} onChange={setGroups} />
          <StockLocationPicker
            value={location}
            onChange={setLocation}
            options={columns.map((c) => ({ key: c.key, name: [c.company, c.name].filter(Boolean).join(" · ") }))}
            testId="select-company-stock-location"
          />
          <ZeroStockToggle showZeroStock={zeros} setShowZeroStock={setZeros} />
        </StockFilterBar>
        {filtered.length > 0 ? (
          <QuantityTable
            ordered={ordered}
            sections={new Map(sections)}
            visible={visible}
            complete={complete}
            canViewCosts={canViewCosts}
            currency={currency ?? "USD"}
            resetKey={JSON.stringify([search, location, zeros, groups])}
          />
        ) : (
          <EmptyState
            icon={Package}
            title={t("location-inventory.noMatchingItems")}
            description={t("location-inventory.tryAdjustingYourSearch")}
          />
        )}
      </Card>
    </div>
  );
}

type StockRow = ReturnType<typeof companyStockRows>[number];
type StockColumn = { key: string; company?: string; name: string };
type StockSection = { label: string; rows: StockRow[] };

function QuantityTable({
  ordered,
  sections,
  visible,
  complete,
  canViewCosts,
  currency,
  resetKey,
}: {
  ordered: { row: StockRow; key: string }[];
  sections: Map<string, StockSection>;
  visible: StockColumn[];
  complete: boolean;
  canViewCosts: boolean;
  currency: string;
  resetKey: string;
}) {
  const { t, tNode } = useModuleTranslation(locationInventoryCatalog);
  const { formatNumber, formatMoney } = useFormatters();
  const paging = useClientTablePagination(ordered.length, 50, resetKey);
  const shown = paging.paginate(ordered);
  const show = (value: number | undefined) => formatNumber(value, { maximumFractionDigits: 3, placeholder: "—" });
  const showMoney = (value: Decimal | undefined) =>
    value === undefined
      ? "—"
      : formatMoney(value.toFixed(2, Decimal.ROUND_HALF_UP), {
          currency,
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        });
  const locationKeys = visible.map((column) => column.key);
  const total = (row: StockRow) => visible.reduce((sum, c) => sum + (row.quantities.get(c.key) ?? 0), 0);
  const allRows = ordered.map(({ row }) => row);
  const columnTotals = new Map(
    visible.map((c) => [c.key, allRows.reduce((sum, row) => sum + (row.quantities.get(c.key) ?? 0), 0)]),
  );
  const grandTotal = [...columnTotals.values()].reduce((sum, value) => sum + value, 0);
  const grandValue = canViewCosts ? sumCompanyStockValues(allRows, locationKeys) : undefined;
  return (
    <>
      <div className="w-full max-w-full overflow-x-auto md:px-5">
        <MobileCardsTable mobileLayout="scroll" className={stockTableClass}>
          <thead className={stockHeaderClass}>
            <tr className={stockHeaderRowClass}>
              <th scope="col" className={stockNameHeaderClass + " w-[clamp(15rem,30vw,27rem)]"}>
                {t("location-inventory.itemName")}
              </th>
              {visible.map((c) => (
                <th scope="col" key={c.key} className={stockNumberHeaderClass}>
                  <span className="block text-xs">{c.company}</span>
                  {c.name}
                </th>
              ))}
              {complete && (
                <th scope="col" className={stockNumberHeaderClass + " border-s"}>
                  {t("location-inventory.totalQuantity")}
                </th>
              )}
              {canViewCosts && (
                <>
                  <th scope="col" className={stockNumberHeaderClass}>
                    {t("location-inventory.avgCost")}
                  </th>
                  <th scope="col" className={stockNumberHeaderClass}>
                    {t("location-inventory.totalValue2")}
                  </th>
                </>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {shown.map(({ row, key }, index) => {
              const section = sections.get(key)!;
              const avgCost = canViewCosts ? companyStockAverageCost(row, locationKeys) : undefined;
              const value = canViewCosts ? companyStockValue(row, locationKeys) : undefined;
              return (
                <Fragment key={row.key}>
                  {(index === 0 || shown[index - 1].key !== key) && (
                    <StockGroupHeading
                      groupName={section.label}
                      stickyLabels
                      count={section.rows.length}
                      colSpan={visible.length + 1 + Number(complete) + (canViewCosts ? 2 : 0)}
                      quantity={complete ? show(section.rows.reduce((sum, item) => sum + total(item), 0)) : undefined}
                    >
                      {canViewCosts && (
                        <span className="ms-3">{showMoney(sumCompanyStockValues(section.rows, locationKeys))}</span>
                      )}
                    </StockGroupHeading>
                  )}
                  <tr className="transition-colors hover-elevate" data-testid="company-stock-item-row">
                    <th scope="row" className={stockNameCellClass + " text-start"}>
                      <div className="w-[clamp(15rem,30vw,27rem)] whitespace-normal break-words">
                        {[...row.names].join(" / ")}
                      </div>
                    </th>
                    {visible.map((c) => {
                      const qty = row.quantities.get(c.key);
                      return (
                        <td key={c.key} className={stockQuantityCellClass}>
                          <span
                            className={
                              qty === undefined
                                ? "opacity-30"
                                : qty < 0
                                  ? "text-destructive-soft-foreground"
                                  : undefined
                            }
                          >
                            {show(qty)}
                          </span>
                        </td>
                      );
                    })}
                    {complete && (
                      <td className="px-4 py-2 text-end font-mono font-semibold whitespace-nowrap border-s">
                        {show(total(row))}
                      </td>
                    )}
                    {canViewCosts && (
                      <>
                        <td className="px-4 py-2 text-end font-mono text-muted-foreground whitespace-nowrap">
                          {showMoney(avgCost)}
                        </td>
                        <td className="px-4 py-2 text-end font-mono font-medium whitespace-nowrap">
                          <span className={value?.lt(0) ? "text-destructive-soft-foreground" : undefined}>
                            {showMoney(value)}
                          </span>
                        </td>
                      </>
                    )}
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
          <tfoot>
            <tr className={stockFooterClass}>
              <td className="px-4 py-2.5 whitespace-nowrap sticky start-0 bg-muted z-10">
                {tNode("location-inventory.totalItems", { count: ordered.length })}
              </td>
              {visible.map((c) => (
                <td key={c.key} className="px-4 py-2.5 text-end font-mono whitespace-nowrap text-muted-foreground">
                  {show(columnTotals.get(c.key))}
                </td>
              ))}
              {complete && (
                <td className="px-4 py-2.5 text-end font-mono whitespace-nowrap border-s">{show(grandTotal)}</td>
              )}
              {canViewCosts && (
                <>
                  <td className="px-4 py-2.5 text-end font-mono whitespace-nowrap text-muted-foreground">—</td>
                  <td className="px-4 py-2.5 text-end font-mono whitespace-nowrap">{showMoney(grandValue)}</td>
                </>
              )}
            </tr>
          </tfoot>
        </MobileCardsTable>
      </div>
      <PaginationBar
        page={paging.page}
        pageSize={paging.pageSize}
        totalPages={paging.totalPages}
        total={ordered.length}
        onPageChange={paging.setPage}
        noun={t("location-inventory.items")}
      />
    </>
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
          className="w-full sm:w-48 justify-between font-normal"
          aria-label={t("location-inventory.stockGroups")}
          data-testid="company-stock-groups"
        >
          <span className="truncate">
            {selected.length === 0
              ? t("location-inventory.allGroups")
              : selected.length === 1
                ? label(selected[0])
                : `${t("location-inventory.stockGroups")} (${selected.length})`}
          </span>
          <ChevronDown className="h-4 w-4 shrink-0" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 max-w-[90vw] p-2">
        <SearchField
          value={query}
          placeholder={t("location-inventory.searchGroups")}
          onValueChange={setQuery}
          propagateEscape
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

/**
 * "Available Waste Bales" card for the Waste Dispatch page: the paged
 * product-group table with expandable per-bale rows, the running totals row,
 * and the search / select-all controls.
 *
 * Extracted from WasteDispatchOptimized.tsx during the P1 god-file split.
 * Purely presentational — all queries and selection state come from
 * useWasteDispatchModel.
 */

import { formatFixed } from "@/lib/format";
import { Fragment } from "react";
import { Boxes, Loader2, ChevronDown, ChevronRight, Trash2 } from "lucide-react";
import { PaginationBar } from "@/components/PaginationBar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { ErrorState } from "@/components/ui/page-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { baleMatchesSearch } from "../optimizedData";
import { WasteDispatchViewingAmount } from "../WasteDispatchViewingAmount";
import type { WasteBale } from "../optimizedTypes";
import { SearchField } from "@/components/ui/search-field";
import { ActionsTableHead } from "../../shared/ActionsTableHead";
import { type WasteDispatchModel, WasteBaleSummaryRow } from "./WasteBaleSummaryRow";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog, factoryRawText } from "@/i18n/catalog/factory-raw";

const groupCheckboxProps = (group: WasteDispatchModel["groups"][number]) => ({
  "aria-label": factoryRawText("factory-raw.select6", { productName: String(group.productName) }),
  "data-testid": `checkbox-group-${group.productId}`,
});

function BaleCheckbox(props: { bale: WasteBale; checked: boolean; onToggle: (bale: WasteBale) => void }) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  const { bale, checked, onToggle } = props;
  return (
    <Checkbox
      checked={checked}
      onCheckedChange={() => onToggle(bale)}
      aria-label={t("factory-raw.select5", { referenceNumber: String(bale.referenceNumber) })}
    />
  );
}

export function WasteBaleGroupTable({ model }: { model: WasteDispatchModel }) {
  const { t, tNode } = useModuleTranslation(factoryRawCatalog);
  const {
    search,
    setSearch,
    balePage,
    setBalePage,
    summaryLoading,
    summaryError,
    refetchSummary,
    groups,
    summaryTotals,
    summaryPagination,
    selectAllMutation,
  } = model;

  return (
    <Card className="overflow-hidden rounded-2xl border-border bg-white shadow-sm dark:bg-slate-900/80">
      <CardHeader className="border-b border-border px-4 pb-3 pt-4 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-warning-soft text-warning-soft-foreground">
              <Boxes className="h-5 w-5" />
            </div>
            <CardTitle className="text-base font-bold tracking-tight sm:text-lg">
              {t("factory-raw.availableWasteBales")}
            </CardTitle>
            {!summaryLoading && (
              <Badge
                variant="outline"
                className="border-warning-soft-border bg-warning-soft px-2.5 py-1 text-xs font-semibold text-warning-soft-foreground"
              >
                {tNode("factory-raw.balesProducts", { bales: summaryTotals.bales, total: summaryPagination.total })}
              </Badge>
            )}
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <SearchField
              placeholder={t("factory-raw.filterBalesOrProducts")}
              value={search}
              onValueChange={setSearch}
              wrapperClassName="min-w-0 flex-1 sm:w-56 sm:flex-none"
              className="h-9 rounded-lg border-border bg-muted text-xs focus-visible:ring-orange-500"
              data-testid="input-search-bales"
            />
            <Button
              variant="default"
              size="sm"
              className="h-9 rounded-lg bg-orange-600 px-4 text-xs font-semibold text-white shadow-sm hover:bg-orange-700 dark:bg-orange-600 dark:hover:bg-orange-500"
              disabled={summaryTotals.bales === 0 || selectAllMutation.isPending}
              onClick={() => selectAllMutation.mutate()}
              data-testid="button-select-all-waste"
            >
              {selectAllMutation.isPending && <Loader2 className="me-1 h-3.5 w-3.5 animate-spin" />}
              {t("factory-raw.selectAllMatching")}
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="p-3 sm:p-4">
        {summaryLoading && !groups.length ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : summaryError ? (
          <ErrorState onAction={() => void refetchSummary()} actionLabel={t("factory-raw.tryAgain")} />
        ) : groups.length === 0 ? (
          <div className="py-12 text-center text-muted-foreground">
            <Trash2 className="mx-auto mb-3 h-10 w-10 opacity-25" />
            <p className="text-sm">{t("factory-raw.noMatchingGarbageOr")}</p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto rounded-xl">
              <Table mobileLayout="cards" wrapperClassName="rounded-xl border-border" className="text-foreground">
                <WasteBaleGroupHeader />
                <TableBody>
                  {groups.map((group) => (
                    <WasteBaleGroupRow key={group.productId} group={group} model={model} />
                  ))}

                  <WasteBaleSummaryRow summaryTotals={summaryTotals} totalProducts={summaryPagination.total} />
                </TableBody>
              </Table>
            </div>

            <PaginationBar
              page={balePage}
              totalPages={summaryPagination.totalPages}
              total={summaryPagination.total}
              pageSize={summaryPagination.limit}
              onPageChange={setBalePage}
              noun={t("factory-raw.products")}
            />
          </>
        )}
      </CardContent>
    </Card>
  );
}

function WasteBaleGroupRow({
  group,
  model,
}: {
  group: WasteDispatchModel["groups"][number];
  model: WasteDispatchModel;
}) {
  const { t, tNode } = useModuleTranslation(factoryRawCatalog);
  const {
    debouncedSearch,
    expandedGroups,
    selectedBales,
    selected,
    toggleExpandGroup,
    toggleGroupSelection,
    toggleBale,
    groupQueryById,
  } = model;

  const isExpanded = expandedGroups.has(group.productId);
  const selectedInGroup = selectedBales.filter(
    (bale) => bale.productId === group.productId && baleMatchesSearch(bale, debouncedSearch)
  ).length;
  const allSelected = group.baleCount > 0 && selectedInGroup === group.baleCount;
  const partiallySelected = selectedInGroup > 0 && !allSelected;
  const groupCheckState: boolean | "indeterminate" = allSelected ? true : partiallySelected ? "indeterminate" : false;
  const detailQuery = groupQueryById.get(group.productId);
  const bales = (detailQuery?.data as WasteBale[] | undefined) ?? [];
  const renderWasteDispatchViewingAmount = () => (
    <TableRow
      className={
        allSelected
          ? "bg-orange-100/70 dark:bg-orange-500/15"
          : partiallySelected
            ? "bg-orange-50/70 dark:bg-orange-500/10"
            : "transition-colors hover:bg-orange-50/60 dark:hover:bg-slate-800/80"
      }
    >
      <TableCell className="px-3 py-2">
        <Checkbox
          checked={groupCheckState}
          onCheckedChange={() => void toggleGroupSelection(group)}
          {...groupCheckboxProps(group)}
        />
      </TableCell>
      <TableCell className="cursor-pointer px-3 py-2.5" onClick={() => toggleExpandGroup(group.productId)}>
        <div className="flex items-center gap-2">
          {isExpanded ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 rtl:-scale-x-100" />
          )}
          <span className="text-sm font-semibold tracking-tight">{group.productName}</span>
          {selectedInGroup > 0 && (
            <Badge variant="outline" className="text-xs">
              {tNode("factory-raw.selected2", { selectedInGroup })}
            </Badge>
          )}
        </div>
      </TableCell>
      <TableCell className="cursor-pointer px-3 py-2" onClick={() => toggleExpandGroup(group.productId)}>
        <BadgeSection group={group} />
      </TableCell>
      <TableCell
        className="cursor-pointer px-3 py-2 text-end text-sm"
        onClick={() => toggleExpandGroup(group.productId)}
      >
        {group.baleCount}
      </TableCell>
      <TableCell
        className="cursor-pointer px-3 py-2 text-end text-sm"
        onClick={() => toggleExpandGroup(group.productId)}
      >
        {formatFixed(group.totalWeight, 1)}
      </TableCell>
      <TableCell
        className="cursor-pointer px-3 py-2 text-end text-xs text-muted-foreground"
        onClick={() => toggleExpandGroup(group.productId)}
      >
        <WasteDispatchViewingAmount value={group.avgRate} positiveOnly />
      </TableCell>
      <TableCell
        className="cursor-pointer px-3 py-2 text-end text-sm font-medium"
        onClick={() => toggleExpandGroup(group.productId)}
      >
        <WasteDispatchViewingAmount value={group.totalCost} positiveOnly />
      </TableCell>
    </TableRow>
  );
  return (
    <Fragment>
      {renderWasteDispatchViewingAmount()}

      {isExpanded && detailQuery?.isLoading && (
        <TableRow>
          <TableCell colSpan={7} className="py-4 text-center">
            <Loader2 className="mx-auto h-4 w-4 animate-spin" />
          </TableCell>
        </TableRow>
      )}
      {isExpanded && detailQuery?.isError && (
        <TableRow>
          <TableCell colSpan={7} className="py-3 text-center text-xs text-destructive">
            {t("factory-raw.couldNotLoadBale")}
          </TableCell>
        </TableRow>
      )}
      {isExpanded &&
        !detailQuery?.isLoading &&
        bales.map((bale) => <WasteBaleDetailRow key={bale.id} {...{ bale, selected, toggleBale }} />)}
    </Fragment>
  );
}

function WasteBaleDetailRow({
  bale,
  selected,
  toggleBale,
}: Pick<WasteDispatchModel, "selected" | "toggleBale"> & { bale: WasteBale }) {
  return (
    <TableRow
      className={`cursor-pointer text-xs transition-colors ${selected.has(bale.id) ? "bg-orange-100/70 dark:bg-orange-500/15" : "bg-slate-50/80 hover:bg-warning-soft dark:bg-slate-800/50 dark:hover:bg-slate-800"}`}
      onClick={() => toggleBale(bale)}
      data-testid={`row-bale-${bale.id}`}
    >
      <TableCell className="px-3 py-1.5 ps-5" onClick={(event) => event.stopPropagation()}>
        <BaleCheckbox bale={bale} checked={selected.has(bale.id)} onToggle={toggleBale} />
      </TableCell>
      <TableCell className="px-3 py-1.5 ps-8" colSpan={2}>
        <div className="flex items-center gap-2">
          <span className="font-mono font-semibold text-primary">{bale.referenceNumber}</span>
          <span className="text-muted-foreground">{bale.locationName}</span>
        </div>
      </TableCell>
      <TableCell className="px-3 py-1.5 text-end">1</TableCell>
      <TableCell className="px-3 py-1.5 text-end">{formatFixed(bale.weightKg, 1)}</TableCell>
      <TableCell className="px-3 py-1.5 text-end text-muted-foreground">
        <WasteDispatchViewingAmount value={bale.totalCost} positiveOnly />
      </TableCell>
      <TableCell className="px-3 py-1.5 text-end">
        <WasteDispatchViewingAmount value={bale.totalCost} positiveOnly />
      </TableCell>
    </TableRow>
  );
}

function WasteBaleGroupHeader() {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <TableHeader className="bg-muted">
      <TableRow className="border-b border-border bg-muted">
        <ActionsTableHead className="w-8 px-3 py-2" label={t("factory-raw.select")} />
        <TableHead className="px-3 py-2 text-xs">{t("factory-raw.product")}</TableHead>
        <TableHead className="px-3 py-2 text-xs">{t("factory-raw.category")}</TableHead>
        <TableHead className="px-3 py-2 text-end text-xs">{t("factory-raw.bales")}</TableHead>
        <TableHead className="px-3 py-2 text-end text-xs">{t("factory-raw.weightKg")}</TableHead>
        <TableHead className="px-3 py-2 text-end text-xs">{t("factory-raw.avgRate")}</TableHead>
        <TableHead className="px-3 py-2 text-end text-xs">{t("factory-raw.totalCost")}</TableHead>
      </TableRow>
    </TableHeader>
  );
}

function BadgeSection({ group }: { group: WasteDispatchModel["groups"][number] }) {
  return (
    <Badge
      variant="outline"
      className={
        group.categoryName.toUpperCase().includes("GARBAGE")
          ? "rounded-md border-warning-soft-border bg-warning-soft px-2 py-0.5 text-[11px] font-semibold uppercase text-warning-soft-foreground"
          : "border-transparent bg-info-soft text-info-soft-foreground rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase"
      }
    >
      {group.categoryName}
    </Badge>
  );
}

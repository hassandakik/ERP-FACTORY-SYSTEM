/**
 * "Available Waste Bales" card for the Waste Dispatch page: the paged
 * product-group table with expandable per-bale rows, the running totals row,
 * and the search / select-all controls.
 *
 * Extracted from WasteDispatchOptimized.tsx during the P1 god-file split.
 * Purely presentational — all queries and selection state come from
 * useWasteDispatchModel.
 */

import { Boxes, Loader2, Trash2 } from "lucide-react";
import { PaginationBar } from "@/components/PaginationBar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/page-state";
import { SearchField } from "@/components/ui/search-field";
import { type WasteDispatchModel, WasteBaleTable } from "./WasteBaleTable";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

export function WasteBaleGroupTable({ model }: { model: WasteDispatchModel }) {
  const { t, tNode } = useModuleTranslation(factoryRawCatalog);
  const {
    search,
    setSearch,
    groupsPager,
    summaryLoading,
    summaryError,
    refetchSummary,
    groups,
    summaryTotals,
    summaryPagination,
    selectAllMutation,
  } = model;

  return (
    <Card className="overflow-hidden rounded-2xl border-border bg-card shadow-sm">
      <CardHeader className="border-b border-border px-4 pb-3 pt-4 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Boxes className="h-5 w-5" />
            </div>
            <CardTitle className="text-base font-bold tracking-tight sm:text-lg">
              {t("factory-raw.availableWasteBales")}
            </CardTitle>
            {!summaryLoading && (
              <Badge
                variant="outline"
                className="border-primary/20 bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary"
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
              className="h-9 rounded-lg border-border bg-muted text-xs"
              data-testid="input-search-bales"
            />
            <Button
              variant="default"
              disabled={summaryTotals.bales === 0}
              isLoading={selectAllMutation.isPending && t("factory-raw.selectAllMatching")}
              onClick={() => selectAllMutation.mutate()}
              data-testid="button-select-all-waste"
            >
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
            <WasteBaleTable model={model} />

            <PaginationBar
              {...groupsPager}
              totalPages={summaryPagination.totalPages}
              total={summaryPagination.total}
              pageSize={summaryPagination.limit}
              noun={t("factory-raw.products")}
            />
          </>
        )}
      </CardContent>
    </Card>
  );
}

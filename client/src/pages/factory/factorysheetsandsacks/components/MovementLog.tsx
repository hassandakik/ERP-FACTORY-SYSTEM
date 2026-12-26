/**
 * MovementLog — extracted sub-component.
 *
 * Extracted from FactorySheetsAndSacks.tsx during the Phase 4 god-file split.
 */
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { History } from "lucide-react";

import type { SheetsAndSacksItem } from "../types";
import { fmtDateTime } from "../utils";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { useMovementLogState } from "./useMovementLogState";
import { MovementLogContent } from "./MovementLogContent";
import { MovementLogColumnFilters, MovementLogSummary } from "./MovementLogSummary";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

export function MovementLog({ items }: { items: SheetsAndSacksItem[] }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const {
    period,
    setPeriod,
    direction,
    setDirection,
    filterItemId,
    setFilterItemId,
    from,
    to,
    isLoading,
    isError,
    isFetching,
    error,
    logEntriesData,
    refetch,
    logEntries,
    byDay,
    totals,
    dayTotal,
    shownEntries,
    columnRules,
  } = useMovementLogState();

  return (
    <div className="space-y-4">
      {/* Filter bar */}
      <div className="flex flex-wrap gap-2 items-center">
        <ReportPeriodFilter
          value={period}
          onChange={setPeriod}
          shortcuts={["today", "yesterday", "last_7_days", "this_month"]}
        />
        <div className="flex flex-wrap items-center gap-2 sm:ms-auto">
          {/* Direction filter */}
          <Select
            value={direction}
            onValueChange={(v) => setDirection(v as React.SetStateAction<"all" | "IN" | "OUT">)}
          >
            <SelectTrigger aria-label={t("factory-stock.direction")} className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("factory-stock.allMoves")}</SelectItem>
              <SelectItem value="IN">{t("factory-stock.stockIn")}</SelectItem>
              <SelectItem value="OUT">{t("factory-stock.stockOut")}</SelectItem>
            </SelectContent>
          </Select>

          {/* Item filter */}
          <Select value={filterItemId} onValueChange={setFilterItemId}>
            <SelectTrigger aria-label={t("factory-stock.item")} className="w-40">
              <SelectValue placeholder={t("factory-stock.allItems")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("factory-stock.allItems")}</SelectItem>
              {items.map((i) => (
                <SelectItem key={i.id} value={String(i.id)}>
                  {i.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <RowsExportMenu
            title={t("factory-stock.sheetsAndSacksMovements")}
            sheetName={t("factory-stock.movements")}
            rows={logEntries}
            columns={[
              { header: t("factory-stock.date"), value: (e) => fmtDateTime(e.createdAt) },
              { header: t("factory-stock.item"), value: (e) => e.itemName },
              { header: t("factory-stock.type"), value: (e) => e.itemType },
              {
                header: t("factory-stock.action"),
                value: (e) => (e.action === "IN" ? "IN" : e.action === "OUT" ? "OUT" : "ADJ"),
              },
              { header: t("factory-stock.packs"), value: (e) => e.packs, type: "number" },
              { header: t("factory-stock.pcs"), value: (e) => e.pieces, type: "number" },
              { header: t("factory-stock.unit"), value: (e) => e.unitPrice, type: "number" },
              { header: t("factory-stock.value"), value: (e) => e.totalValue, type: "number" },
              { header: t("factory-stock.notes"), value: (e) => e.notes },
            ]}
            period={{ from: from || null, to: to || null }}
            resource="factory.production"
          />
        </div>
      </div>

      {isError && (
        <ErrorState
          title={t("factory-stock.couldNotLoadMovement")}
          description={logEntriesData ? t("factory-stock.showingTheLastLoaded4") : error?.message}
          actionLabel={t("factory-stock.retry")}
          onAction={() => void refetch()}
          actionPending={isFetching}
        />
      )}

      {logEntries.length > 0 && <MovementLogSummary totals={totals} count={logEntries.length} />}
      <MovementLogColumnFilters rules={columnRules} />

      {/* Day-by-day log */}
      {isLoading ? (
        <LoadingState title={t("factory-stock.loadingMovementRecords")} />
      ) : shownEntries.length === 0 ? (
        !isError && <NoMovementRecordsForSection />
      ) : (
        <MovementLogContent byDay={byDay} dayTotal={dayTotal} />
      )}
    </div>
  );
}

function NoMovementRecordsForSection() {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <EmptyState
      icon={History}
      title={t("factory-stock.noMovementRecordsFor")}
      description={t("factory-stock.useAddStockOr")}
      className="py-16"
    />
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

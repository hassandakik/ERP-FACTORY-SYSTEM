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

export function MovementLog({ items }: { items: SheetsAndSacksItem[] }) {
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
            <SelectTrigger aria-label="Direction" className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Moves</SelectItem>
              <SelectItem value="IN">Stock In ↑</SelectItem>
              <SelectItem value="OUT">Stock Out ↓</SelectItem>
            </SelectContent>
          </Select>

          {/* Item filter */}
          <Select value={filterItemId} onValueChange={setFilterItemId}>
            <SelectTrigger aria-label="Item" className="w-40">
              <SelectValue placeholder="All Items" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Items</SelectItem>
              {items.map((i) => (
                <SelectItem key={i.id} value={String(i.id)}>
                  {i.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <RowsExportMenu
            title="Sheets and Sacks Movements"
            sheetName="Movements"
            rows={logEntries}
            columns={[
              { header: "Date", value: (e) => fmtDateTime(e.createdAt) },
              { header: "Item", value: (e) => e.itemName },
              { header: "Type", value: (e) => e.itemType },
              { header: "Action", value: (e) => (e.action === "IN" ? "IN" : e.action === "OUT" ? "OUT" : "ADJ") },
              { header: "Packs", value: (e) => e.packs, type: "number" },
              { header: "Pcs", value: (e) => e.pieces, type: "number" },
              { header: "Unit $", value: (e) => e.unitPrice, type: "number" },
              { header: "Value", value: (e) => e.totalValue, type: "number" },
              { header: "Notes", value: (e) => e.notes },
            ]}
            period={{ from: from || null, to: to || null }}
            resource="factory.production"
          />
        </div>
      </div>

      {isError && (
        <ErrorState
          title="Could not load movement records"
          description={logEntriesData ? "Showing the last loaded movement records." : error?.message}
          actionLabel="Retry"
          onAction={() => void refetch()}
          actionPending={isFetching}
        />
      )}

      {logEntries.length > 0 && <MovementLogSummary totals={totals} count={logEntries.length} />}
      <MovementLogColumnFilters rules={columnRules} />

      {/* Day-by-day log */}
      {isLoading ? (
        <LoadingState title="Loading movement records…" />
      ) : shownEntries.length === 0 ? (
        !isError && (
          <EmptyState
            icon={History}
            title="No movement records for this period."
            description='Use "Add Stock" (↑) or "Deduct" (↓) buttons to log movements.'
            className="py-16"
          />
        )
      ) : (
        <MovementLogContent byDay={byDay} dayTotal={dayTotal} />
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

// Extracted from ./FactoryCustomerStatement.tsx
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { SearchField } from "@/components/ui/search-field";
import { TabsContent } from "@/components/ui/tabs";
import { X } from "lucide-react";
import { fmtMoney, fmtNum } from "./statementHelpers";
import { FactoryCustomerStatementTransactionsTable } from "./FactoryCustomerStatementTransactionsTable";
import { PeriodFilter } from "@/components/ui/period-filter";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { BalanceEntry } from "@/pages/factory/factorycustomerstatement/statementHelpers";
import type { StatementData } from "@/pages/factory/factorycustomerstatement/statementHelpers";
import type { useFactoryCustomerStatementState } from "./useFactoryCustomerStatementState";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { UseMutationResult } from "@tanstack/react-query";
import { labelled } from "../shared/factoryA11yProps";

export function FactoryCustomerStatementTab({
  filterDestination,
  setFilterDestination,
  filterDateFrom,
  filterDateTo,
  setFilterDateFrom,
  setFilterDateTo,
  hasFilters,
  filteredHistory,
  statement,
  totals,
  statementRules,
  formatDisplayDate,
  navigate,
  recordChanges,
  rowNotes,
  saveRowNote,
  savingRowNote,
  setRowNotes,
  draftNote,
  setDraftNote,
  saveNoteMutation,
}: {
  filterDestination: string;
  setFilterDestination: Dispatch<SetStateAction<string>>;
  filterDateFrom: string;
  filterDateTo: string;
  setFilterDateFrom: Dispatch<SetStateAction<string>>;
  setFilterDateTo: Dispatch<SetStateAction<string>>;
  hasFilters: string;
  filteredHistory: BalanceEntry[];
  statement: StatementData;
  totals: { totalBales: number; totalAmountDebit: number; totalAmountCredit: number; totalKg: number };
  statementRules: ReturnType<typeof useFactoryCustomerStatementState>["statementRules"];
  formatDisplayDate: (date: Date | string) => string;
  navigate: ReturnType<typeof useFactoryCustomerStatementState>["navigate"];
  recordChanges: ExistingRecordChangeAccess;
  rowNotes: Record<string | number, string>;
  saveRowNote: (entryId: number | string, note: string) => Promise<void>;
  savingRowNote: number | null;
  setRowNotes: Dispatch<SetStateAction<Record<string | number, string>>>;
  draftNote: string | null;
  setDraftNote: Dispatch<SetStateAction<string | null>>;
  saveNoteMutation: UseMutationResult<void, Error, string, unknown>;
}) {
  return (
    <TabsContent value="statement">
      {renderFactoryCustomerStatementFilters(
        filterDestination,
        setFilterDestination,
        filterDateFrom,
        filterDateTo,
        setFilterDateFrom,
        setFilterDateTo,
        hasFilters,
        filteredHistory,
        statement
      )}

      {/* Totals bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
        <div className="rounded-xl border p-3">
          <p className="text-xs text-muted-foreground mb-0.5">Total Bales</p>
          <p className="text-lg font-bold font-mono" data-testid="text-total-bales">
            {fmtNum(totals.totalBales)}
          </p>
        </div>
        <div className="rounded-xl border p-3">
          <p className="text-xs text-muted-foreground mb-0.5">Total Invoiced</p>
          <p className="text-lg font-bold font-mono" data-testid="text-total-debit">
            {fmtMoney(totals.totalAmountDebit)}
          </p>
        </div>
        <div className="rounded-xl border p-3">
          <p className="text-xs text-muted-foreground mb-0.5">Total Paid</p>
          <p className="text-lg font-bold font-mono" data-testid="text-total-credit">
            {fmtMoney(totals.totalAmountCredit)}
          </p>
        </div>
      </div>

      {/* Statement table */}
      {statementRules.controls}
      <FactoryCustomerStatementTransactionsTable
        filteredHistory={filteredHistory}
        formatDisplayDate={formatDisplayDate}
        hasFilters={hasFilters || (statementRules.noMatches ? "columns" : "")}
        navigate={navigate}
        recordChanges={recordChanges}
        rowNotes={rowNotes}
        saveRowNote={saveRowNote}
        savingRowNote={savingRowNote}
        setRowNotes={setRowNotes}
      />

      {/* Statement Note */}
      <div className="rounded-xl border p-4 mt-4 space-y-2">
        <p className="text-sm font-semibold">Statement Note</p>
        <p className="text-xs text-muted-foreground">This note appears on exported PDF and Excel statements.</p>
        <Textarea
          value={draftNote ?? ""}
          onChange={(e) => setDraftNote(e.target.value)}
          placeholder="Add a note for this customer's statement..."
          rows={3}
          readOnly={!recordChanges.allowed}
          title={recordChanges.reason ?? undefined}
          {...labelled("Statement Note", "textarea-statement-note")}
        />
        {recordChanges.allowed && (
          <Button
            size="sm"
            onClick={() => saveNoteMutation.mutate(draftNote ?? "")}
            disabled={saveNoteMutation.isPending}
            data-testid="button-save-statement-note"
          >
            {saveNoteMutation.isPending ? "Saving…" : "Save Note"}
          </Button>
        )}
      </div>
    </TabsContent>
  );
}

function renderFactoryCustomerStatementFilters(
  filterDestination: string,
  setFilterDestination: React.Dispatch<React.SetStateAction<string>>,
  filterDateFrom: string,
  filterDateTo: string,
  setFilterDateFrom: React.Dispatch<React.SetStateAction<string>>,
  setFilterDateTo: React.Dispatch<React.SetStateAction<string>>,
  hasFilters: string,
  filteredHistory: BalanceEntry[],
  statement: StatementData
) {
  return (
    <FactoryCustomerStatementFilters
      filterDestination={filterDestination}
      setFilterDestination={setFilterDestination}
      filterDateFrom={filterDateFrom}
      filterDateTo={filterDateTo}
      setFilterDateFrom={setFilterDateFrom}
      setFilterDateTo={setFilterDateTo}
      hasFilters={hasFilters}
      rowCount={{ visible: filteredHistory.length, total: statement.balanceHistory.length }}
    />
  );
}

export function FactoryCustomerStatementFilters({
  filterDestination,
  setFilterDestination,
  filterDateFrom,
  filterDateTo,
  setFilterDateFrom,
  setFilterDateTo,
  hasFilters,
  rowCount,
}: Pick<
  ReturnType<typeof useFactoryCustomerStatementState>,
  | "filterDestination"
  | "setFilterDestination"
  | "filterDateFrom"
  | "filterDateTo"
  | "setFilterDateFrom"
  | "setFilterDateTo"
  | "hasFilters"
> & { rowCount?: { visible: number; total: number } }) {
  return (
    <div className="flex flex-wrap items-end gap-3 mb-4">
      <div className="flex flex-col gap-1">
        <label className="text-xs text-muted-foreground font-medium">Destination</label>
        <SearchField
          value={filterDestination}
          onValueChange={setFilterDestination}
          placeholder="Filter by destination…"
          wrapperClassName="w-full sm:w-48"
          data-testid="input-filter-destination"
        />
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-xs text-muted-foreground font-medium">Period</label>
        <PeriodFilter
          value={{
            fromDate: filterDateFrom,
            toDate: filterDateTo,
            preset: filterDateFrom || filterDateTo ? "custom" : "all_time",
          }}
          onChange={(v) => {
            setFilterDateFrom(v.fromDate);
            setFilterDateTo(v.toDate);
          }}
          data-testid="customer-statement-period"
        />
      </div>
      {hasFilters && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setFilterDestination("");
            setFilterDateFrom("");
            setFilterDateTo("");
          }}
          data-testid="button-clear-filters"
        >
          <X className="h-4 w-4 me-1" />
          Clear filters
        </Button>
      )}
      {rowCount && (
        <p className="text-xs text-muted-foreground ms-auto self-end">
          {rowCount.visible} of {rowCount.total} rows
        </p>
      )}
    </div>
  );
}

import { formatUsdTrimmed } from "@/lib/moneyDisplay";
// Extracted from ./FactoryCustomerStatement.tsx
import { formatNumber } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { SearchField } from "@/components/ui/search-field";
import { TabsContent } from "@/components/ui/tabs";
import { X } from "lucide-react";

import { FactoryCustomerStatementTransactionsTable } from "./FactoryCustomerStatementTransactionsTable";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { BalanceEntry } from "@/pages/factory/factorycustomerstatement/statementHelpers";
import type { StatementData } from "@/pages/factory/factorycustomerstatement/statementHelpers";
import type { useFactoryCustomerStatementState } from "./useFactoryCustomerStatementState";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { UseMutationResult } from "@tanstack/react-query";
import { labelled } from "../shared/factoryA11yProps";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export function FactoryCustomerStatementTab(props: {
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
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <TabsContent value="statement">
      {renderFactoryCustomerStatementFilters({
        filterDestination: props.filterDestination,
        setFilterDestination: props.setFilterDestination,
        filterDateFrom: props.filterDateFrom,
        filterDateTo: props.filterDateTo,
        setFilterDateFrom: props.setFilterDateFrom,
        setFilterDateTo: props.setFilterDateTo,
        hasFilters: props.hasFilters,
        filteredHistory: props.filteredHistory,
        statement: props.statement,
      })}

      {/* Totals bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
        <TotalBalesSection props={props} />
        <div className="rounded-xl border p-3">
          <p className="text-xs text-muted-foreground mb-0.5">{t("factory-sales.totalInvoiced")}</p>
          <p className="text-lg font-bold font-mono" data-testid="text-total-debit">
            {formatUsdTrimmed(props.totals.totalAmountDebit)}
          </p>
        </div>
        <div className="rounded-xl border p-3">
          <p className="text-xs text-muted-foreground mb-0.5">{t("factory-sales.totalPaid2")}</p>
          <p className="text-lg font-bold font-mono" data-testid="text-total-credit">
            {formatUsdTrimmed(props.totals.totalAmountCredit)}
          </p>
        </div>
      </div>

      {/* Statement table */}
      {props.statementRules.controls}
      <FactoryCustomerStatementTransactionsTable
        filteredHistory={props.filteredHistory}
        formatDisplayDate={props.formatDisplayDate}
        hasFilters={props.hasFilters || (props.statementRules.noMatches ? "columns" : "")}
        navigate={props.navigate}
        recordChanges={props.recordChanges}
        rowNotes={props.rowNotes}
        saveRowNote={props.saveRowNote}
        savingRowNote={props.savingRowNote}
        setRowNotes={props.setRowNotes}
      />

      {/* Statement Note */}
      <div className="rounded-xl border p-4 mt-4 space-y-2">
        <p className="text-sm font-semibold">{t("factory-sales.statementNote")}</p>
        <p className="text-xs text-muted-foreground">{t("factory-sales.thisNoteAppearsOn")}</p>
        <Textarea
          value={props.draftNote ?? ""}
          onChange={(e) => props.setDraftNote(e.target.value)}
          placeholder={t("factory-sales.addANoteFor")}
          rows={3}
          readOnly={!props.recordChanges.allowed}
          title={props.recordChanges.reason ?? undefined}
          {...labelled(t("factory-sales.statementNote"), "textarea-statement-note")}
        />
        {props.recordChanges.allowed && (
          <Button
            size="sm"
            onClick={() => props.saveNoteMutation.mutate(props.draftNote ?? "")}
            disabled={props.saveNoteMutation.isPending}
            data-testid="button-save-statement-note"
          >
            {props.saveNoteMutation.isPending ? t("factory-sales.saving") : t("factory-sales.saveNote")}
          </Button>
        )}
      </div>
    </TabsContent>
  );
}

function TotalBalesSection({
  props,
}: {
  props: {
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
  };
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="rounded-xl border p-3">
      <p className="text-xs text-muted-foreground mb-0.5">{t("factory-sales.totalBales")}</p>
      <p className="text-lg font-bold font-mono" data-testid="text-total-bales">
        {formatNumber(props.totals.totalBales)}
      </p>
    </div>
  );
}

function renderFactoryCustomerStatementFilters({
  filterDestination,
  setFilterDestination,
  filterDateFrom,
  filterDateTo,
  setFilterDateFrom,
  setFilterDateTo,
  hasFilters,
  filteredHistory,
  statement,
}: {
  filterDestination: string;
  setFilterDestination: React.Dispatch<React.SetStateAction<string>>;
  filterDateFrom: string;
  filterDateTo: string;
  setFilterDateFrom: React.Dispatch<React.SetStateAction<string>>;
  setFilterDateTo: React.Dispatch<React.SetStateAction<string>>;
  hasFilters: string;
  filteredHistory: BalanceEntry[];
  statement: StatementData;
}) {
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

export function FactoryCustomerStatementFilters(
  props: Pick<
    ReturnType<typeof useFactoryCustomerStatementState>,
    | "filterDestination"
    | "setFilterDestination"
    | "filterDateFrom"
    | "filterDateTo"
    | "setFilterDateFrom"
    | "setFilterDateTo"
    | "hasFilters"
  > & { rowCount?: { visible: number; total: number } }
) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="flex flex-wrap items-end gap-3 mb-4">
      <div className="flex flex-col gap-1">
        <label className="text-xs text-muted-foreground font-medium">{t("factory-sales.destination2")}</label>
        <SearchField
          value={props.filterDestination}
          onValueChange={props.setFilterDestination}
          placeholder={t("factory-sales.filterByDestination")}
          wrapperClassName="w-full sm:w-48"
          data-testid="input-filter-destination"
        />
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-xs text-muted-foreground font-medium">{t("factory-sales.period")}</label>
        <ReportPeriodFilter
          value={{
            fromDate: props.filterDateFrom,
            toDate: props.filterDateTo,
            preset: props.filterDateFrom || props.filterDateTo ? "custom" : "all_time",
          }}
          onChange={(v) => {
            props.setFilterDateFrom(v.fromDate);
            props.setFilterDateTo(v.toDate);
          }}
          data-testid="customer-statement-period"
        />
      </div>
      {props.hasFilters && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            props.setFilterDestination("");
            props.setFilterDateFrom("");
            props.setFilterDateTo("");
          }}
          data-testid="button-clear-filters"
        >
          <X className="h-4 w-4 me-1" />
          {t("factory-sales.clearFilters")}
        </Button>
      )}
      {props.rowCount && (
        <p className="text-xs text-muted-foreground ms-auto self-end">
          {tNode("factory-sales.ofRows", { visible: props.rowCount.visible, total: props.rowCount.total })}
        </p>
      )}
    </div>
  );
}

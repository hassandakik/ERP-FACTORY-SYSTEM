import { formatFixed } from "@/lib/format";
import { useCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
// Extracted from ./FactoryEmployeeBonusesTab.tsx to keep that module under the source-size cap.
import { Columns3, Filter, Gift, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { bonusName, bonusDate, useFactoryEmployeeBonusesTabState } from "./useFactoryEmployeeBonusesTabState";
import { SearchField } from "@/components/ui/search-field";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { FactoryEmployeeBonusesTabSectionContent } from "./FactoryEmployeeBonusesTabSectionContent";

type Row = ReturnType<typeof useFactoryEmployeeBonusesTabState>["shownBonuses"][number];
const columns = defineLoadedTableColumns(
  ["employee", "date"] as const,
  { employee: "Employee Name", date: "Date" },
  { employee: "text", date: "date" },
  { employee: (r: Row) => bonusName(r), date: (r: Row) => bonusDate(r).slice(0, 10) || null }
);

export function FactoryEmployeeBonusesTabSection(
  props: Pick<
    ReturnType<typeof useFactoryEmployeeBonusesTabState>,
    | "bonuses"
    | "empFilter"
    | "employees"
    | "endDate"
    | "exportBonusesCsv"
    | "isLoading"
    | "recordChanges"
    | "search"
    | "setAddOpen"
    | "setDeleteConfirm"
    | "setEmpFilter"
    | "setEndDate"
    | "setSearch"
    | "setShowFilters"
    | "setStartDate"
    | "setVisibleColumns"
    | "showFilters"
    | "shownBonuses"
    | "startDate"
    | "totalBonuses"
    | "visibleColumns"
  >
) {
  const { selectedCompany } = useCompany();
  const rules = useToolbarColumnRules(
    props.isLoading ? [] : props.shownBonuses,
    columns,
    JSON.stringify([
      selectedCompany?.id,
      selectedCompany?.role,
      props.empFilter,
      props.startDate,
      props.endDate,
      props.search,
    ]),
    "employee-bonuses",
    "Bonus column filters"
  );
  return (
    <section className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm">
      {/* Employees hub "Bonuses" tab: the Payroll hub PageHeader titles the page; keep the record count only. */}
      <div className="flex flex-wrap items-center justify-end gap-3 border-b border-border/70 px-4 py-3 sm:px-5">
        <span className="rounded-full border border-success-soft-border bg-background/80 px-3 py-1 text-xs font-medium text-success-soft-foreground">
          {props.isLoading ? "Loading bonuses" : props.shownBonuses.length + " records"}
        </span>
      </div>
      <div className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap gap-3 items-end justify-between">
          <div>
            <Label className="text-xs text-muted-foreground mb-1 block">Employee</Label>
            <Select value={props.empFilter} onValueChange={props.setEmpFilter}>
              <SelectTrigger className="w-48 bg-background" aria-label="Employee" data-testid="select-bonus-emp-filter">
                <SelectValue placeholder="All employees" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Employees</SelectItem>
                {props.employees.map((e) => (
                  <SelectItem key={e.id} value={String(e.id)}>
                    {e.firstName} {e.lastName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <DropdownMenu>
              {renderBonusColumnsButton()}
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>Visible columns</DropdownMenuLabel>
                <DropdownMenuCheckboxItem checked disabled>
                  Employee Name
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem checked disabled>
                  Date
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem
                  checked={props.visibleColumns.amount}
                  onCheckedChange={(value) => props.setVisibleColumns((c) => ({ ...c, amount: value === true }))}
                >
                  Amount
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem
                  checked={props.visibleColumns.notes}
                  onCheckedChange={(value) => props.setVisibleColumns((c) => ({ ...c, notes: value === true }))}
                >
                  Notes
                </DropdownMenuCheckboxItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button
              variant="outline"
              className={props.showFilters ? "border-success bg-success-soft" : "bg-background"}
              onClick={() => props.setShowFilters((open) => !open)}
              aria-expanded={props.showFilters}
              data-testid="button-bonus-filters"
            >
              <Filter className="me-2 h-4 w-4" />
              Filters
            </Button>
            <ExportButton
              kind="csv"
              className="bg-background"
              onClick={props.exportBonusesCsv}
              disabled={props.isLoading || props.shownBonuses.length === 0}
              data-testid="button-bonus-export"
            />
            {props.recordChanges.canCreate("POST", "/api/factory/employee-bonuses") && (
              <Button
                onClick={() => props.setAddOpen(true)}
                className="bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                data-testid="button-add-bonus"
              >
                <Plus className="h-4 w-4 me-2" /> Add Bonus
              </Button>
            )}
          </div>
        </div>
        {props.showFilters && (
          <div className="grid gap-3 rounded-xl border border-border/70 bg-muted/30 p-3 sm:grid-cols-[minmax(180px,1fr)_auto_auto] sm:items-end">
            <div>
              <Label htmlFor="bonus-search" className="mb-1.5 block text-xs text-muted-foreground">
                Name or notes
              </Label>
              <SearchField
                id="bonus-search"
                value={props.search}
                onValueChange={props.setSearch}
                placeholder="Search bonuses..."
                data-testid="input-bonus-search"
              />
            </div>
            <div>
              <Label className="mb-1.5 block text-xs text-muted-foreground">Period</Label>
              <ReportPeriodFilter
                value={{
                  fromDate: props.startDate,
                  toDate: props.endDate,
                  preset: props.startDate || props.endDate ? "custom" : "all_time",
                }}
                onChange={(v) => {
                  props.setStartDate(v.fromDate);
                  props.setEndDate(v.toDate);
                }}
                data-testid="bonus-period-filter"
              />
            </div>
            <Button
              variant="ghost"
              onClick={() => {
                props.setSearch("");
                props.setStartDate("");
                props.setEndDate("");
              }}
            >
              Clear
            </Button>
          </div>
        )}

        {!props.isLoading && (
          <div
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-success-soft-border bg-emerald-50/90 px-4 py-3 dark:bg-emerald-950/35"
            data-testid="bonus-total-banner"
          >
            <Gift className="h-4 w-4 text-success-soft-foreground shrink-0" />
            <span className="text-sm font-medium text-success-soft-foreground">
              Total bonuses (period and employee filters)
            </span>
            <strong className="text-lg font-bold tabular-nums text-success-soft-foreground">
              {formatFixed(props.totalBonuses)}
            </strong>
          </div>
        )}

        {rules.controls}
        {props.isLoading ? (
          <div className="space-y-2">
            {[...Array(4)].map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : rules.filteredRows.length === 0 ? (
          <Card className="border-dashed bg-muted/20">
            <CardContent className="py-12 text-center text-muted-foreground">
              <Gift className="h-10 w-10 mx-auto mb-3 opacity-40" />
              <p>{props.bonuses.length > 0 ? "No bonuses match these filters." : "No bonuses recorded yet."}</p>
            </CardContent>
          </Card>
        ) : (
          <FactoryEmployeeBonusesTabSectionContent
            recordChanges={props.recordChanges}
            setDeleteConfirm={props.setDeleteConfirm}
            shownBonuses={rules.filteredRows}
            visibleColumns={props.visibleColumns}
          />
        )}
      </div>
    </section>
  );
}

function renderBonusColumnsButton() {
  return (
    <DropdownMenuTrigger asChild>
      <Button variant="outline" className="bg-background" data-testid="button-bonus-columns">
        <Columns3 className="me-2 h-4 w-4" />
        Columns
      </Button>
    </DropdownMenuTrigger>
  );
}

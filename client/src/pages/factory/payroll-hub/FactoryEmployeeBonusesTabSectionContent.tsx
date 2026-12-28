// Extracted from ./FactoryEmployeeBonusesTabSection.tsx
import type { BonusRecord } from "@/pages/factory/payroll-hub/useFactoryEmployeeBonusesTabState";
import type { DataTableColumn } from "@/components/ui/data-table";
import { formatFixed } from "@/lib/format";
import { CalendarDays, Trash2, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";

import {
  bonusDate,
  bonusName,
  dateLabel,
  useFactoryEmployeeBonusesTabState,
} from "./useFactoryEmployeeBonusesTabState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog, factoryPayrollText, FactoryPayrollMessage } from "@/i18n/catalog/factory-payroll";
import { sumRows } from "@/lib/sumRows";

const EMPLOYEE_NAME_TO_DATE_COLUMNS: DataTableColumn<BonusRecord>[] = [
  {
    id: "employeeName",
    header: (
      <span className="flex items-center gap-2">
        <UserRound className="h-4 w-4 text-success-soft-foreground" />
        <FactoryPayrollMessage k="factory-payroll.employeeName" />
      </span>
    ),
    get label() {
      return factoryPayrollText("factory-payroll.employeeName");
    },
    headerClassName: "min-w-40",
    className: "py-3.5 font-semibold",
    cellProps: (b) => ({ "data-testid": `bonus-name-${b.id}` }),
    cell: (b) => bonusName(b),
  },
  {
    id: "date",
    header: (
      <span className="flex items-center gap-2">
        <CalendarDays className="h-4 w-4 text-success-soft-foreground" />
        <FactoryPayrollMessage k="factory-payroll.date" />
      </span>
    ),
    get label() {
      return factoryPayrollText("factory-payroll.date");
    },
    headerClassName: "min-w-36",
    className: "py-3.5 text-sm text-muted-foreground",
    cellProps: (b) => ({ "data-testid": `bonus-date-${b.id}` }),
    cell: (b) => dateLabel(bonusDate(b)),
  },
];

const AMOUNT_COLUMN: DataTableColumn<BonusRecord> = {
  id: "amount",
  header: <FactoryPayrollMessage k="factory-payroll.amount" />,
  numeric: true,
  className: "py-3.5 font-mono font-semibold text-success-soft-foreground",
  cell: (b) => formatFixed(b.amount),
  total: (rows) => formatFixed(sumRows(rows, (b) => b.amount)),
};

export function FactoryEmployeeBonusesTabSectionContent({
  recordChanges,
  setDeleteConfirm,
  shownBonuses,
  visibleColumns,
}: Pick<
  Pick<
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
  >,
  "recordChanges" | "setDeleteConfirm" | "shownBonuses" | "visibleColumns"
>) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <>
      <div className="hidden overflow-x-auto rounded-xl border border-border/80 shadow-sm sm:block">
        <DataTable
          columns={[
            ...EMPLOYEE_NAME_TO_DATE_COLUMNS,
            Boolean(visibleColumns.amount) && AMOUNT_COLUMN,
            Boolean(visibleColumns.notes) && {
              id: "notes",
              header: t("factory-payroll.notes"),
              className: "max-w-72 truncate py-3.5 text-sm text-muted-foreground",
              cellProps: (b) => ({ title: b.notes || undefined }),
              cell: (b) => b.notes || "—",
            },
            {
              id: "actions",
              header: "",
              label: t("factory-payroll.actions"),
              phone: "actions",
              cell: (b) => {
                return (
                  recordChanges.allowed && (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="hover:bg-destructive/10"
                      aria-label={t("factory-payroll.reverseBonusFor", { bonusName: String(bonusName(b)) })}
                      onClick={() => setDeleteConfirm(b)}
                      data-testid={`button-delete-bonus-${b.id}`}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  )
                );
              },
            },
          ]}
          rows={shownBonuses}
          rowKey={(b) => b.id}
          rowProps={(b) => ({
            className: "even:bg-muted/20 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/15",
            "data-testid": `row-bonus-${b.id}`,
          })}
        />
      </div>

      <div className="sm:hidden space-y-2">
        {shownBonuses.map((b) => (
          <Card key={b.id} className="rounded-xl border-border/70 shadow-sm" data-testid={`card-bonus-${b.id}`}>
            <CardContent className="p-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-sm break-words">{bonusName(b)}</p>
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <CalendarDays className="h-3.5 w-3.5" />
                    {dateLabel(bonusDate(b))}
                  </p>
                  {visibleColumns.notes && b.notes ? (
                    <p className="text-xs text-muted-foreground mt-1 break-words">{b.notes}</p>
                  ) : null}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {visibleColumns.amount && (
                    <span className="font-mono text-success-soft-foreground text-sm font-semibold tabular-nums">
                      {formatFixed(b.amount)}
                    </span>
                  )}
                  {recordChanges.allowed && (
                    <Button
                      aria-label={t("factory-payroll.delete")}
                      size="icon"
                      variant="ghost"
                      onClick={() => setDeleteConfirm(b)}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}

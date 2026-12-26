import type { ReactNode } from "react";
import { labelSet } from "@/i18n/labelSet";
import { useCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
// Extracted from ./FactoryEmployeeAdvancesTab.tsx to keep that module under the source-size cap.
import { Banknote, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { today } from "./FactoryEmployeeAdvancesTabTypes";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { useFactoryEmployeeAdvancesTabState } from "./useFactoryEmployeeAdvancesTabState";
import { ErrorState } from "@/components/ui/page-state";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog, factoryPayrollText } from "@/i18n/catalog/factory-payroll";

type Row = ReturnType<typeof useFactoryEmployeeAdvancesTabState>["advances"][number];
const columns = defineLoadedTableColumns(
  ["employee", "date", "status"] as const,
  labelSet(
    { employee: "factory-payroll.employee", date: "factory-payroll.date", status: "factory-payroll.status" },
    factoryPayrollText
  ),
  { employee: "text", date: "date", status: "text" },
  {
    employee: (r: Row) => [r.firstName, r.lastName].filter(Boolean).join(" ") || null,
    date: (r: Row) => r.advanceDate?.slice(0, 10) || null,
    status: (r: Row) =>
      r.fullyPaid ? factoryPayrollText("factory-payroll.paid2") : factoryPayrollText("factory-payroll.open"),
  }
);

export function FactoryEmployeeAdvancesTabSection({
  refetch,
  isError,
  advancesData,
  advances,
  empFilter,
  isLoading,
  recordChanges,
  setDeleteConfirm,
  setRepayForm,
  setRepayOpen,
  statusFilter,
}: Pick<
  ReturnType<typeof useFactoryEmployeeAdvancesTabState>,
  | "advances"
  | "empFilter"
  | "isLoading"
  | "recordChanges"
  | "setDeleteConfirm"
  | "setRepayForm"
  | "setRepayOpen"
  | "statusFilter"
  | "advancesData"
  | "isError"
  | "refetch"
>) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const { selectedCompany } = useCompany();
  const rules = useToolbarColumnRules(
    isLoading || isError ? [] : advances,
    columns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, empFilter, statusFilter]),
    "employee-advances",
    t("factory-payroll.advanceColumnFilters")
  );
  const shown = isError ? advances : rules.filteredRows;
  const renderEmployeeAdvanceRow = () =>
    isError && !advancesData ? (
      <TableRow>
        <TableCell colSpan={7}>
          <ErrorState
            onAction={() => void refetch()}
            actionLabel={t("factory-payroll.tryAgain")}
            className="border-0"
          />
        </TableCell>
      </TableRow>
    ) : shown.length === 0 ? (
      <TableRow>
        <TableCell colSpan={7}>
          <div className="flex flex-col items-center gap-2 py-10 text-center">
            <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center">
              <Banknote className="h-5 w-5 text-muted-foreground" />
            </div>
            <p className="text-sm font-medium">
              {rules.active ? t("factory-payroll.noAdvancesMatchThe") : t("factory-payroll.noAdvancesFound")}
            </p>
            <p className="text-xs text-muted-foreground">
              {statusFilter !== "all" || empFilter !== "all"
                ? t("factory-payroll.tryAdjustingYourFilters")
                : t("factory-payroll.addAnAdvanceTo")}
            </p>
          </div>
        </TableCell>
      </TableRow>
    ) : (
      shown.map((adv) => (
        <EmployeeAdvanceRow key={adv.id} {...{ adv, recordChanges, setRepayOpen, setRepayForm, setDeleteConfirm }} />
      ))
    );
  return (
    <div className="border rounded-xl overflow-x-auto">
      <div className="px-3 pt-2">{rules.controls}</div>
      <Table mobileLayout="cards">
        <EmployeeAdvancesHeader />
        <TableBodySection isLoading={isLoading} renderEmployeeAdvanceRow={renderEmployeeAdvanceRow} />
      </Table>
    </div>
  );
}

function EmployeeAdvancesHeader() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <TableHeader>
      <TableRow className="bg-muted/40 hover:bg-muted/40">
        <TableHead className="text-xs h-9 font-semibold">{t("factory-payroll.employee")}</TableHead>
        <TableHead className="text-xs h-9 font-semibold">{t("factory-payroll.date")}</TableHead>
        <TableHead className="text-xs h-9 font-semibold text-end">{t("factory-payroll.amount")}</TableHead>
        <TableHead className="text-xs h-9 font-semibold text-end">{t("factory-payroll.remaining2")}</TableHead>
        <TableHead className="text-xs h-9 font-semibold">{t("factory-payroll.status")}</TableHead>
        <TableHead className="text-xs h-9 font-semibold">{t("factory-payroll.notes")}</TableHead>
        <TableHead className="text-xs h-9 w-24">
          <span className="sr-only">{t("factory-payroll.actions")}</span>
        </TableHead>
      </TableRow>
    </TableHeader>
  );
}

function EmployeeAdvanceRow({
  adv,
  recordChanges,
  setRepayOpen,
  setRepayForm,
  setDeleteConfirm,
}: Pick<
  ReturnType<typeof useFactoryEmployeeAdvancesTabState>,
  "recordChanges" | "setRepayOpen" | "setRepayForm" | "setDeleteConfirm"
> & { adv: Row }) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const fmtUsd = useDisplayUsdFormatter();
  return (
    <TableRow className="hover:bg-muted/40" data-testid={`row-advance-${adv.id}`}>
      <TableCell className="font-medium py-3">
        {adv.firstName} {adv.lastName}
      </TableCell>
      <TableCell className="py-3 text-sm text-muted-foreground">{adv.advanceDate}</TableCell>
      <TableCell className="py-3 text-end font-mono text-sm">{fmtUsd(adv.amount)}</TableCell>
      <TableCell className="py-3 text-end font-mono text-sm">
        {adv.fullyPaid ? (
          <span className="text-muted-foreground/40">—</span>
        ) : (
          <span className="text-warning-soft-foreground">{fmtUsd(adv.remainingBalance)}</span>
        )}
      </TableCell>
      <TableCell className="py-3">
        <Badge
          variant="secondary"
          className={`text-xs no-default-active-elevate ${
            adv.fullyPaid
              ? "bg-success-soft text-success-soft-foreground"
              : "bg-warning-soft text-warning-soft-foreground"
          }`}
        >
          {adv.fullyPaid ? t("factory-payroll.paid2") : t("factory-payroll.open")}
        </Badge>
      </TableCell>
      <TableCell className="py-3 text-sm text-muted-foreground max-w-32 truncate">{adv.notes || "—"}</TableCell>
      <TableCell className="py-3">
        <EmployeeAdvanceActions {...{ adv, recordChanges, setRepayOpen, setRepayForm, setDeleteConfirm }} />
      </TableCell>
    </TableRow>
  );
}

function EmployeeAdvanceActions({
  adv,
  recordChanges,
  setRepayOpen,
  setRepayForm,
  setDeleteConfirm,
}: Parameters<typeof EmployeeAdvanceRow>[0]) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  if (!recordChanges.allowed) return null;
  return (
    <div className="flex gap-1 justify-end">
      {!adv.fullyPaid && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setRepayOpen(adv);
            setRepayForm({
              repaymentDate: today(),
              amount: adv.remainingBalance,
              cashAccountId: "",
              notes: "",
            });
          }}
          data-testid={`button-repay-${adv.id}`}
        >
          <RotateCcw className="h-3 w-3 me-1" /> {t("factory-payroll.repay")}
        </Button>
      )}
      <Button
        aria-label={t("factory-payroll.delete")}
        size="icon"
        variant="ghost"
        onClick={() => setDeleteConfirm(adv)}
        data-testid={`button-delete-advance-${adv.id}`}
      >
        <Trash2 className="h-4 w-4 text-destructive" />
      </Button>
    </div>
  );
}

function TableBodySection({
  isLoading,
  renderEmployeeAdvanceRow,
}: {
  isLoading: boolean;
  renderEmployeeAdvanceRow: () => ReactNode | ReactNode[];
}) {
  return (
    <TableBody>
      {isLoading
        ? [...Array(4)].map((_, i) => (
            <TableRow key={i}>
              <TableCell>
                <Skeleton className="h-4 w-28" />
              </TableCell>
              <TableCell>
                <Skeleton className="h-4 w-20" />
              </TableCell>
              <TableCell>
                <Skeleton className="h-4 w-16 ms-auto" />
              </TableCell>
              <TableCell>
                <Skeleton className="h-4 w-16 ms-auto" />
              </TableCell>
              <TableCell>
                <Skeleton className="h-5 w-16 rounded-full" />
              </TableCell>
              <TableCell>
                <Skeleton className="h-4 w-24" />
              </TableCell>
              <TableCell></TableCell>
            </TableRow>
          ))
        : renderEmployeeAdvanceRow()}
    </TableBody>
  );
}

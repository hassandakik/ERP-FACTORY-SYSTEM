import { labelSet } from "@/i18n/labelSet";
import { useCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
// Extracted from ./FactoryEmployeeDetail.tsx to keep that module under the source-size cap.
import { Building, CreditCard, Phone } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { ReportExportMenu } from "@/components/export/ReportExportMenu";
import { PersonInfoCard, PersonInfoRow } from "@/pages/factory/people/PersonDetailParts";
import { PersonAttendancePanel } from "@/pages/factory/people/PersonAttendancePanel";
import { EmployeeAdvancesCard } from "@/pages/factory/people/EmployeeAdvancesCard";
import { PersonFormDialog } from "@/pages/factory/people/PersonFormDialog";
import { EmployeeFormFields } from "@/pages/factory/people/EmployeeFormFields";
import type { Employee, EmployeeDetailTab, StatementRow } from "./FactoryEmployeeDetailTypes";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { useFactoryEmployeeDetailState } from "./useFactoryEmployeeDetailState";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog, factoryStaffText } from "@/i18n/catalog/factory-staff";

const day = (v: unknown) => (v ? (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10) : null);
const statementColumns = defineLoadedTableColumns(
  ["date", "voucher"] as const,
  labelSet({ date: "factory-staff.date2", voucher: "factory-staff.voucher2" }, factoryStaffText),
  { date: "date", voucher: "text" },
  { date: (r: StatementRow) => day(r.voucherDate), voucher: (r: StatementRow) => r.voucherNumber }
);

export function FactoryEmployeeDetailSection({
  activeTab,
  employee,
  exportBusy,
  exportStatement,
  formatDate,
  fullName,
  refetchStatement,
  setRequestedTab,
  showAdvancesTab,
  showAttendanceTab,
  statement,
  statementRows,
  stmtError,
  stmtLoading,
}: Pick<
  ReturnType<typeof useFactoryEmployeeDetailState>,
  | "activeTab"
  | "exportBusy"
  | "exportStatement"
  | "formatDate"
  | "refetchStatement"
  | "setRequestedTab"
  | "showAdvancesTab"
  | "showAttendanceTab"
  | "statement"
  | "statementRows"
  | "stmtError"
  | "stmtLoading"
> & { employee: Employee; fullName: string }) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const fmt = useDisplayUsdFormatter();
  const { selectedCompany } = useCompany();
  const rules = useToolbarColumnRules(
    stmtLoading || stmtError ? [] : statementRows,
    statementColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, employee.id, stmtLoading, stmtError]),
    "employee-statement",
    t("factory-staff.employeeStatementFilters")
  );
  const shown = stmtError ? statementRows : rules.filteredRows;
  return (
    <div className="flex-1 min-w-0">
      <Tabs value={activeTab} onValueChange={(value) => setRequestedTab(value as EmployeeDetailTab)}>
        <TabsList className="mb-4" aria-label={t("factory-staff.factoryEmployeeDetails")}>
          <TabsTrigger value="profile" data-testid="tab-profile">
            {t("factory-staff.profile")}
          </TabsTrigger>
          <TabsTrigger value="statement" data-testid="tab-statement">
            {t("factory-staff.statement")}
          </TabsTrigger>
          {showAdvancesTab && (
            <TabsTrigger value="advances" data-testid="tab-advances">
              {t("factory-staff.advances")}
            </TabsTrigger>
          )}
          {showAttendanceTab && (
            <TabsTrigger value="attendance" data-testid="tab-attendance">
              {t("factory-staff.attendance2")}
            </TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="profile" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <PersonInfoCard title={t("factory-staff.personal")}>
              <PersonInfoRow
                label={t("factory-staff.firstName")}
                value={employee.firstName}
                testId="text-detail-first-name"
              />
              <PersonInfoRow
                label={t("factory-staff.lastName")}
                value={employee.lastName}
                testId="text-detail-last-name"
              />
            </PersonInfoCard>
            <PersonInfoCard title={t("factory-staff.contact")} icon={Phone}>
              <PersonInfoRow label={t("factory-staff.phone")} value={employee.phone} testId="text-detail-phone" />
            </PersonInfoCard>
            <PersonInfoCard title={t("factory-staff.employment")} icon={Building}>
              <PersonInfoRow label={t("factory-staff.employeeCode")} value={employee.code} testId="text-detail-code" />
              <PersonInfoRow
                label={t("factory-staff.department")}
                value={employee.department}
                testId="text-detail-department"
              />
              <PersonInfoRow
                label={t("factory-staff.dateJoined")}
                value={formatDate(employee.joinDate)}
                testId="text-detail-joined"
              />
            </PersonInfoCard>
            <PersonInfoCard title={t("factory-staff.compensation")} icon={CreditCard}>
              <PersonInfoRow
                label={t("factory-staff.monthlySalary")}
                value={fmt(employee.monthlySalary)}
                testId="text-detail-salary"
              />
              <PersonInfoRow label={t("factory-staff.currentBalance")} value={fmt(employee.currentBalance)} />
              <PersonInfoRow label={t("factory-staff.totalDeposits")} value={fmt(employee.totalDeposits)} />
              <PersonInfoRow label={t("factory-staff.totalWithdrawals")} value={fmt(employee.totalWithdrawals)} />
            </PersonInfoCard>
          </div>
        </TabsContent>

        <TabsContent value="statement" className="space-y-4">
          <ExcelSection exportBusy={exportBusy} statementRows={statementRows} exportStatement={exportStatement} />
          <Card>
            <CardHeader className="pb-2 pt-4 px-5">
              <CardTitle className="text-sm text-muted-foreground">{t("factory-staff.runningStatement")}</CardTitle>
            </CardHeader>
            <CardContent className="px-5 pb-4 overflow-x-auto">
              {rules.controls}
              {rules.noMatches && (
                <p className="text-sm text-muted-foreground">{t("factory-staff.noTransactionsMatchThe")}</p>
              )}
              {stmtLoading ? (
                <div className="space-y-2">
                  {[...Array(5)].map((_, i) => (
                    <Skeleton key={i} className="h-10 w-full" />
                  ))}
                </div>
              ) : stmtError && !statement ? (
                <ErrorState onAction={() => void refetchStatement()} actionLabel={t("factory-staff.tryAgain")} />
              ) : statementRows.length === 0 ? (
                <EmptyState title={t("factory-staff.noTransactionsYet")} />
              ) : (
                <DataTable
                  columns={statementTableColumns(fmt, formatDate)}
                  rows={shown}
                  rowKey={(row) => row.id}
                  rowProps={(row) => ({ "data-testid": `row-stmt-${row.id}` })}
                />
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {showAdvancesTab && (
          <TabsContent value="advances" className="space-y-4">
            <EmployeeAdvancesCard employeeId={employee.id} formatDate={formatDate} formatAmount={fmt} />
          </TabsContent>
        )}

        {showAttendanceTab && (
          <TabsContent value="attendance" className="space-y-4">
            <PersonAttendancePanel
              endpoint={`/api/factory/employee-attendance/employee/${employee.id}`}
              personName={fullName}
              kind="employee"
              formatDate={formatDate}
            />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}

export function FactoryEmployeeDetailDialogSection({
  editForm,
  editOpen,
  setEditForm,
  setEditOpen,
  updateMutation,
  wrapAdminAction,
}: Pick<
  ReturnType<typeof useFactoryEmployeeDetailState>,
  "editForm" | "editOpen" | "setEditForm" | "setEditOpen" | "updateMutation" | "wrapAdminAction"
>) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <PersonFormDialog
      open={editOpen}
      onOpenChange={setEditOpen}
      title={t("factory-staff.editEmployee")}
      description={t("factory-staff.updateEmployeeDetails")}
      onSave={() => wrapAdminAction(() => updateMutation.mutate(editForm), t("factory-staff.saveEmployee"))}
      saving={updateMutation.isPending}
      testIds={{ dialog: "dialog-edit-employee", cancel: "button-cancel-edit", save: "button-save-edit" }}
    >
      <EmployeeFormFields
        values={editForm}
        onChange={(key, value) => setEditForm((form) => ({ ...form, [key]: value }))}
        testIdPrefix="input-edit"
      />
    </PersonFormDialog>
  );
}

function statementTableColumns(
  fmt: ReturnType<typeof useDisplayUsdFormatter>,
  formatDate: ReturnType<typeof useFactoryEmployeeDetailState>["formatDate"]
): DataTableColumn<StatementRow>[] {
  return [
    {
      id: "date",
      header: factoryStaffText("factory-staff.date2"),
      className: "text-sm",
      cell: (row) => formatDate(row.voucherDate),
    },
    {
      id: "voucher",
      header: factoryStaffText("factory-staff.voucher2"),
      className: "font-mono text-xs text-muted-foreground",
      cell: (row) => row.voucherNumber,
    },
    {
      id: "description",
      header: factoryStaffText("factory-staff.description"),
      className: "text-sm",
      cellProps: () => ({ dir: "ltr" }),
      cell: (row) => row.narration || row.description || "—",
    },
    {
      id: "deposit",
      header: factoryStaffText("factory-staff.deposit"),
      numeric: true,
      className: "font-mono text-sm",
      cell: (row) => (row.credit > 0 ? <span className="text-success-soft-foreground">{fmt(row.credit)}</span> : "—"),
    },
    {
      id: "withdrawal",
      header: factoryStaffText("factory-staff.withdrawal"),
      numeric: true,
      className: "font-mono text-sm",
      cell: (row) => (row.debit > 0 ? <span className="text-destructive-soft-foreground">{fmt(row.debit)}</span> : "—"),
    },
    {
      id: "balance",
      header: factoryStaffText("factory-staff.balance"),
      numeric: true,
      className: (row) =>
        `font-mono text-sm font-semibold ${row.balance < 0 ? "text-destructive-soft-foreground" : ""}`,
      cell: (row) => fmt(row.balance),
    },
  ];
}

function ExcelSection({
  exportBusy,
  statementRows,
  exportStatement,
}: {
  exportBusy: boolean;
  statementRows: StatementRow[];
  exportStatement: (format: "excel" | "pdf" | "print") => Promise<void>;
}) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <div className="flex justify-end">
      <ReportExportMenu
        busy={exportBusy}
        disabled={!statementRows.length}
        data-testid="button-statement-export"
        options={[
          {
            id: "excel",
            label: t("factory-staff.excel"),
            kind: "excel",
            onSelect: () => exportStatement("excel"),
          },
          { id: "pdf", label: "PDF", kind: "pdf", onSelect: () => exportStatement("pdf") },
          {
            id: "print",
            label: t("factory-staff.print"),
            kind: "print",
            onSelect: () => exportStatement("print"),
          },
        ]}
      />
    </div>
  );
}

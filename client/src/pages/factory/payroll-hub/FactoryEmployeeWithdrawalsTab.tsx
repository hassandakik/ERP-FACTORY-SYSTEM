import { labelSet } from "@/i18n/labelSet";
import { formatFixed } from "@/lib/format";
import { renderTableBody } from "./renderTableBody";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { Banknote, Users, Loader2, ArrowDownCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Table, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Separator } from "@/components/ui/separator";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { useFactoryEmployeeWithdrawalsTabState } from "./useFactoryEmployeeWithdrawalsTabState";
import { FactoryEmployeeWithdrawalsTabDialog } from "./FactoryEmployeeWithdrawalsTabDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog, factoryPayrollText } from "@/i18n/catalog/factory-payroll";

type EmployeeRow = ReturnType<typeof useFactoryEmployeeWithdrawalsTabState>["employees"][number];
const employeeColumns = defineLoadedTableColumns(
  ["employee", "code"] as const,
  labelSet({ employee: "factory-payroll.employee", code: "factory-payroll.code" }, factoryPayrollText),
  { employee: "text", code: "text" },
  {
    employee: (r: EmployeeRow) => [r.firstName, r.lastName].filter(Boolean).join(" "),
    code: (r: EmployeeRow) => r.code,
  }
);

export default function FactoryEmployeeWithdrawalsTab() {
  const { t, tNode } = useModuleTranslation(factoryPayrollCatalog);
  const {
    wrapAdminAction,
    AdminDialog,
    recordChanges,
    setSingleOpen,
    singleOpen,
    setBulkOpen,
    bulkOpen,
    setSingleForm,
    singleForm,
    bulkForm,
    setBulkForm,
    bulkAmounts,
    setBulkAmounts,
    isError,
    employeesData,
    listComplete,
    refetch,
    employees,
    cashAccounts,
    singleMutation,
    bulkMutation,
    bulkTotal,
  } = useFactoryEmployeeWithdrawalsTabState();
  const company = useOptionalCompany()?.selectedCompany;
  const ready = listComplete && !singleOpen && !bulkOpen;
  const rules = useToolbarColumnRules(
    ready ? employees : [],
    employeeColumns,
    JSON.stringify([company?.id, company?.role, ready]),
    "employee-balances",
    t("factory-payroll.employeeColumnFilters")
  );
  const shown = ready ? rules.filteredRows : employees;

  const renderLoader2 = () => (
    <Button
      onClick={() => wrapAdminAction(() => bulkMutation.mutate(), t("factory-payroll.recordBulkWithdrawal"))}
      disabled={bulkMutation.isPending || !bulkForm.cashAccountId || bulkTotal <= 0}
      data-testid="button-confirm-bulk-withdraw"
    >
      {bulkMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin me-2" /> : null}
      {tNode("factory-payroll.recordWithdrawal", { bulkTotal: formatFixed(bulkTotal) })}
    </Button>
  );
  return (
    <div className="space-y-4">
      {/* Employees hub "Withdrawals" tab: the Payroll hub PageHeader titles the page; keep the actions only. */}
      <div className="flex flex-wrap gap-3 items-center justify-end">
        {recordChanges.allowed && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setSingleOpen(true)} data-testid="button-withdraw-single">
              <ArrowDownCircle className="h-4 w-4 me-2" />
              {t("factory-payroll.withdrawSingle")}
            </Button>
            <Button onClick={() => setBulkOpen(true)} data-testid="button-withdraw-bulk">
              <Users className="h-4 w-4 me-2" />
              {t("factory-payroll.withdrawAllBulk")}
            </Button>
          </div>
        )}
      </div>

      {listComplete
        ? rules.controls
        : employeesData && (
            <p className="text-xs text-muted-foreground">{t("factory-payroll.theCompleteEmployeeDirectory")}</p>
          )}
      {ready && rules.active && !shown.length && (
        <p className="text-sm text-muted-foreground">{t("factory-payroll.noMatchingEmployees")}</p>
      )}
      {isError && !employeesData ? (
        <ErrorState onAction={() => void refetch()} actionLabel={t("factory-payroll.tryAgain")} />
      ) : employees.length === 0 ? (
        <EmptyState icon={Users} title={t("factory-payroll.noActiveEmployeesFound")} />
      ) : (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm text-muted-foreground font-normal flex items-center gap-2">
              <Banknote className="h-4 w-4" />
              {t("factory-payroll.currentBalances")}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="hidden sm:block">
              <Table mobileLayout="cards">
                <EmployeeBalancesHeader />
                {renderTableBody(shown, recordChanges, setSingleForm, setSingleOpen)}
              </Table>
            </div>
            <div className="sm:hidden space-y-2 p-3">
              {shown.map((emp) => {
                const bal = parseFloat(emp.currentBalance || "0");
                return (
                  <Card key={emp.id} data-testid={`card-employee-${emp.id}`}>
                    <CardContent className="p-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-medium text-sm">
                          {emp.firstName} {emp.lastName}
                        </p>
                        <p
                          className={`text-sm font-mono ${bal < 0 ? "text-destructive-soft-foreground" : "text-muted-foreground"}`}
                        >
                          {formatFixed(emp.currentBalance)}
                        </p>
                      </div>
                      {recordChanges.allowed && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setSingleForm((f) => ({ ...f, employeeId: String(emp.id) }));
                            setSingleOpen(true);
                          }}
                        >
                          <ArrowDownCircle className="h-3 w-3 me-1" /> {t("factory-payroll.withdraw")}
                        </Button>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Single Withdrawal Dialog */}
      <FactoryEmployeeWithdrawalsTabDialog
        cashAccounts={cashAccounts}
        employees={employees}
        setSingleOpen={setSingleOpen}
        singleForm={singleForm}
        singleMutation={singleMutation}
        singleOpen={singleOpen}
        wrapAdminAction={wrapAdminAction}
      />
      {/* Bulk Withdrawal Dialog */}
      <Dialog
        open={bulkOpen}
        onOpenChange={(o) => {
          if (!o) setBulkOpen(false);
        }}
      >
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("factory-payroll.bulkWithdrawalAllEmployees")}</DialogTitle>
            <DialogDescription>{t("factory-payroll.enterWithdrawalAmountsFor")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="input-bulk-date">{t("factory-payroll.date")}</Label>
                <Input
                  id="input-bulk-date"
                  type="date"
                  value={bulkForm.date}
                  onChange={(e) => setBulkForm((f) => ({ ...f, date: e.target.value }))}
                  data-testid="input-bulk-date"
                />
              </div>
              <div>
                <Label>{t("factory-payroll.cashAccount")}</Label>
                <UnifiedAccountPicker
                  options={cashAccounts.map((account) => ({ value: String(account.id), name: account.name }))}
                  value={bulkForm.cashAccountId}
                  onChange={(v) => setBulkForm((f) => ({ ...f, cashAccountId: v }))}
                  placeholder={t("factory-payroll.selectAccount")}
                  testId="select-bulk-cash-account"
                />
              </div>
            </div>
            <div>
              <Label htmlFor="input-bulk-notes">{t("factory-payroll.notesOptional")}</Label>
              <Textarea
                id="input-bulk-notes"
                placeholder={t("factory-payroll.optionalNotesForAll")}
                rows={2}
                value={bulkForm.notes}
                onChange={(e) => setBulkForm((f) => ({ ...f, notes: e.target.value }))}
                data-testid="input-bulk-notes"
              />
            </div>
            <Separator />
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium">{t("factory-payroll.employeeAmounts")}</p>
                <Badge variant="outline">
                  {tNode("factory-payroll.total2", { bulkTotal: formatFixed(bulkTotal) })}
                </Badge>
              </div>
              {employees.map((emp) => (
                <div key={emp.id} className="flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">
                      {emp.firstName} {emp.lastName}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {tNode("factory-payroll.balance2", { currentBalance: formatFixed(emp.currentBalance) })}
                    </p>
                  </div>
                  <NumericInput
                    placeholder="0.00"
                    min="0"
                    step="0.01"
                    className="w-28 text-end"
                    value={bulkAmounts[emp.id] || ""}
                    onChange={(e) => setBulkAmounts((p) => ({ ...p, [emp.id]: e.target.value }))}
                    data-testid={`input-bulk-amount-${emp.id}`}
                  />
                </div>
              ))}
            </div>
          </div>
          <DialogFooter className="mt-4">
            <Button variant="outline" onClick={() => setBulkOpen(false)}>
              {t("factory-payroll.cancel")}
            </Button>
            {renderLoader2()}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {AdminDialog}
    </div>
  );
}

function EmployeeBalancesHeader() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <TableHeader className="sticky top-0 z-30 bg-background">
      <TableRow>
        <TableHead>{t("factory-payroll.employee")}</TableHead>
        <TableHead>{t("factory-payroll.code")}</TableHead>
        <TableHead className="text-end">{t("factory-payroll.balance")}</TableHead>
        <TableHead>
          <span className="sr-only">{t("factory-payroll.actions")}</span>
        </TableHead>
      </TableRow>
    </TableHeader>
  );
}

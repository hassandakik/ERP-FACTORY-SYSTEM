import { ArrowLeft, Loader2, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { getAvatarColor } from "@/pages/factory/factoryworkers/utils";
import { ViewUsd } from "@/components/ViewUsd";
import { useFactoryEmployeeDetailState } from "./useFactoryEmployeeDetailState";
import { FactoryEmployeeDetailDialogSection } from "./FactoryEmployeeDetailDialogSection";
import { FactoryEmployeeProfileCard } from "./FactoryEmployeeProfileCard";
import { FactoryEmployeeWithdrawDialog } from "./FactoryEmployeeWithdrawDialog";

export default function FactoryEmployeeDetail() {
  const {
    activeTab,
    exportBusy,
    exportStatement,
    setRequestedTab,
    showAdvancesTab,
    showAttendanceTab,
    statementRows,
    stmtError,
    refetchStatement,
    AdminDialog,
    cashAccounts,
    depositAmount,
    depositDate,
    depositEffectiveDate,
    depositMutation,
    depositNotes,
    depositOpen,
    editForm,
    editOpen,
    empError,
    empLoading,
    employee,
    employeeId,
    formatDate,
    isDeveloper,
    navigate,
    recalcMutation,
    recordChanges,
    setDepositAmount,
    setDepositDate,
    setDepositEffectiveDate,
    setDepositNotes,
    setDepositOpen,
    setEditForm,
    setEditOpen,
    setWithdrawAmount,
    setWithdrawCashAccountId,
    setWithdrawDate,
    setWithdrawNotes,
    setWithdrawOpen,
    statement,
    stmtLoading,
    updateMutation,
    withdrawAmount,
    withdrawCashAccountId,
    withdrawDate,
    withdrawMutation,
    withdrawNotes,
    withdrawOpen,
    wrapAdminAction,
  } = useFactoryEmployeeDetailState();

  if (!employeeId) return <div className="p-8 text-muted-foreground">Invalid employee ID</div>;

  if (empLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-32" />
        <div className="flex gap-6">
          <Skeleton className="w-64 h-80 shrink-0 rounded-md" />
          <Skeleton className="flex-1 h-80 rounded-md" />
        </div>
      </div>
    );
  }

  if (empError || !employee) {
    return (
      <div className="space-y-4">
        <Button
          aria-label="Back"
          variant="ghost"
          size="icon"
          onClick={() => navigate("/factory/payroll-hub?section=employees")}
        >
          <ArrowLeft className="h-4 w-4 rtl:-scale-x-100" />
        </Button>
        <div className="flex items-center justify-center py-20 text-muted-foreground">Employee not found</div>
      </div>
    );
  }

  const fullName = `${employee.firstName} ${employee.lastName}`;
  const avatarColor = getAvatarColor(fullName);
  const balance = parseFloat(employee.currentBalance || "0");

  return (
    <div className="space-y-4">
      <Button
        variant="ghost"
        size="icon"
        onClick={() => navigate("/factory/payroll-hub?section=employees")}
        data-testid="button-back"
        aria-label="Back to Employees"
      >
        <ArrowLeft className="h-4 w-4 rtl:-scale-x-100" />
      </Button>

      <FactoryEmployeeProfileCard
        avatarColor={avatarColor}
        fullName={fullName}
        employee={employee}
        formatDate={formatDate}
        balance={balance}
        recordChanges={recordChanges}
        setEditForm={setEditForm}
        setEditOpen={setEditOpen}
        isDeveloper={isDeveloper}
        wrapAdminAction={wrapAdminAction}
        recalcMutation={recalcMutation}
        activeTab={activeTab}
        exportBusy={exportBusy}
        exportStatement={exportStatement}
        refetchStatement={refetchStatement}
        setRequestedTab={setRequestedTab}
        showAdvancesTab={showAdvancesTab}
        showAttendanceTab={showAttendanceTab}
        statement={statement}
        statementRows={statementRows}
        stmtError={stmtError}
        stmtLoading={stmtLoading}
      />

      <FactoryEmployeeDetailDialogSection
        editForm={editForm}
        editOpen={editOpen}
        setEditForm={setEditForm}
        setEditOpen={setEditOpen}
        updateMutation={updateMutation}
        wrapAdminAction={wrapAdminAction}
      />

      {/* Deposit Dialog */}
      <Dialog open={depositOpen} onOpenChange={setDepositOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>New Deposit for {fullName}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1">
              <Label>Amount *</Label>
              <NumericInput
                min="0.01"
                step="0.01"
                value={depositAmount}
                onChange={(e) => setDepositAmount(e.target.value)}
                placeholder="0.00"
                data-testid="input-deposit-amount"
              />
            </div>
            <div className="space-y-1">
              <Label>Entry Date *</Label>
              <Input
                type="date"
                value={depositDate}
                onChange={(e) => setDepositDate(e.target.value)}
                data-testid="input-deposit-date"
              />
            </div>
            <div className="space-y-1">
              <Label>
                Effective Date <span className="text-muted-foreground">(optional — period it belongs to)</span>
              </Label>
              <Input
                type="date"
                value={depositEffectiveDate}
                onChange={(e) => setDepositEffectiveDate(e.target.value)}
                data-testid="input-deposit-effective-date"
              />
            </div>
            <div className="space-y-1">
              <Label>Notes</Label>
              <Input
                value={depositNotes}
                onChange={(e) => setDepositNotes(e.target.value)}
                placeholder="Optional notes"
                data-testid="input-deposit-notes"
              />
            </div>
            <div className="bg-muted/50 rounded-md p-3 text-sm space-y-1">
              <div className="font-medium text-xs text-muted-foreground mb-1">Accounting Entry</div>
              <div className="flex justify-between">
                <span>DR: Payroll Expense</span>
                <span className="font-mono">
                  <ViewUsd value={depositAmount || 0} />
                </span>
              </div>
              <div className="flex justify-between">
                <span>CR: Employee Account ({employee.code})</span>
                <span className="font-mono">
                  <ViewUsd value={depositAmount || 0} />
                </span>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDepositOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => wrapAdminAction(() => depositMutation.mutate(), "Post Deposit")}
              disabled={depositMutation.isPending || !depositAmount}
              data-testid="button-confirm-deposit"
            >
              {depositMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 me-2 animate-spin" />
                  Posting...
                </>
              ) : (
                <>
                  <TrendingUp className="h-4 w-4 me-2" />
                  Post Deposit
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Withdrawal Dialog */}
      <FactoryEmployeeWithdrawDialog
        withdrawOpen={withdrawOpen}
        setWithdrawOpen={setWithdrawOpen}
        fullName={fullName}
        withdrawAmount={withdrawAmount}
        setWithdrawAmount={setWithdrawAmount}
        withdrawDate={withdrawDate}
        setWithdrawDate={setWithdrawDate}
        withdrawCashAccountId={withdrawCashAccountId}
        setWithdrawCashAccountId={setWithdrawCashAccountId}
        cashAccounts={cashAccounts}
        withdrawNotes={withdrawNotes}
        setWithdrawNotes={setWithdrawNotes}
        employee={employee}
        wrapAdminAction={wrapAdminAction}
        withdrawMutation={withdrawMutation}
      />
      {AdminDialog}
    </div>
  );
}

// Extracted from ./FactoryEmployeeDetail.tsx
import { DollarSign, Calendar, Phone, Loader2, Pencil, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { getInitials } from "@/pages/factory/factoryworkers/utils";
import { PersonStatusBadge } from "@/pages/factory/people/PeopleRoster";
import { ViewUsd } from "@/components/ViewUsd";
import { FactoryEmployeeDetailSection } from "./FactoryEmployeeDetailDialogSection";
import type { Employee } from "@/pages/factory/employee-detail/FactoryEmployeeDetailTypes";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { useFactoryEmployeeDetailState } from "./useFactoryEmployeeDetailState";
import type { StatementRow } from "@/pages/factory/employee-detail/FactoryEmployeeDetailTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

export function FactoryEmployeeProfileCard({
  avatarColor,
  fullName,
  employee,
  formatDate,
  balance,
  recordChanges,
  setEditForm,
  setEditOpen,
  isDeveloper,
  wrapAdminAction,
  recalcMutation,
  activeTab,
  exportBusy,
  exportStatement,
  refetchStatement,
  setRequestedTab,
  showAdvancesTab,
  showAttendanceTab,
  statement,
  statementRows,
  stmtError,
  stmtLoading,
}: {
  avatarColor: string;
  fullName: string;
  employee: Employee;
  formatDate: (val: string | Date | null | undefined) => string;
  balance: number;
  recordChanges: ExistingRecordChangeAccess;
  setEditForm: Dispatch<
    SetStateAction<{ firstName: string; lastName: string; department: string; phone: string; monthlySalary: string }>
  >;
  setEditOpen: Dispatch<SetStateAction<boolean>>;
  isDeveloper: boolean;
  wrapAdminAction: (fn: () => void, label?: string) => void;
  recalcMutation: ReturnType<typeof useFactoryEmployeeDetailState>["recalcMutation"];
  activeTab: "profile" | "statement" | "advances" | "attendance";
  exportBusy: boolean;
  exportStatement: (format: "excel" | "pdf" | "print") => Promise<void>;
  refetchStatement: ReturnType<typeof useFactoryEmployeeDetailState>["refetchStatement"];
  setRequestedTab: (nextValue: "profile" | "statement" | "advances" | "attendance") => void;
  showAdvancesTab: boolean;
  showAttendanceTab: boolean;
  statement: { employee: Employee; rows: StatementRow[] } | undefined;
  statementRows: StatementRow[];
  stmtError: boolean;
  stmtLoading: boolean;
}) {
  const { t, tNode } = useModuleTranslation(factoryStaffCatalog);
  return (
    <div className="flex flex-col lg:flex-row gap-6 items-stretch lg:items-start">
      {/* Left Summary Card */}
      <div className="w-full lg:w-72 shrink-0 space-y-4">
        <Card>
          <CardContent className="p-5 space-y-4">
            <div className="flex flex-col items-center text-center gap-3">
              <Avatar className={`h-20 w-20 text-lg font-bold ${avatarColor}`}>
                <AvatarFallback className={`text-lg font-bold ${avatarColor}`} data-testid="text-employee-avatar">
                  {getInitials(fullName)}
                </AvatarFallback>
              </Avatar>
              <div>
                <h2 className="font-bold text-lg leading-tight" data-testid="text-employee-name">
                  {fullName}
                </h2>
                {employee.department && <p className="text-sm text-muted-foreground mt-0.5">{employee.department}</p>}
              </div>
              <PersonStatusBadge active={employee.active} data-testid="badge-employee-status" />
            </div>

            <div className="border-t pt-3 space-y-2">
              <CodeSection employee={employee} />
              {employee.phone && (
                <div className="flex items-center gap-2 text-sm">
                  <Phone className="h-3 w-3 text-muted-foreground shrink-0" />
                  <span className="text-xs ms-auto" data-testid="text-employee-phone">
                    {employee.phone}
                  </span>
                </div>
              )}
              {employee.joinDate && (
                <div className="flex items-center gap-2 text-sm">
                  <Calendar className="h-3 w-3 text-muted-foreground shrink-0" />
                  <span className="text-xs ms-auto">
                    {tNode("factory-staff.joined2", { joinDate: formatDate(employee.joinDate) })}
                  </span>
                </div>
              )}
              <div className="flex items-center gap-2 text-sm">
                <DollarSign className="h-3 w-3 text-muted-foreground shrink-0" />
                <span className="text-xs font-mono ms-auto">
                  <ViewUsd value={employee.monthlySalary} /> {t("factory-staff.mo")}
                </span>
              </div>
            </div>

            <div className="border-t pt-3 space-y-2">
              <div className="text-center">
                <div className="text-xs text-muted-foreground mb-1">{t("factory-staff.currentBalance")}</div>
                <div
                  className={`text-xl font-bold font-mono ${balance < 0 ? "text-destructive-soft-foreground" : balance > 0 ? "text-success-soft-foreground" : ""}`}
                  data-testid="text-employee-balance"
                >
                  <ViewUsd value={employee.currentBalance} />
                </div>
              </div>
              <EmployeeDepositWithdrawalTotals employee={employee} />
            </div>

            {recordChanges.allowed && (
              <div className="border-t pt-3 space-y-2">
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => {
                    setEditForm({
                      firstName: employee.firstName,
                      lastName: employee.lastName,
                      department: employee.department || "",
                      phone: employee.phone || "",
                      monthlySalary: employee.monthlySalary || "",
                    });
                    setEditOpen(true);
                  }}
                  data-testid="button-edit-employee"
                >
                  <Pencil className="h-3.5 w-3.5 me-2" />
                  {t("factory-staff.edit")}
                </Button>
                {isDeveloper && (
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={() =>
                      wrapAdminAction(() => recalcMutation.mutate(), t("factory-staff.recalculateBalance"))
                    }
                    disabled={recalcMutation.isPending}
                    data-testid="button-recalculate-balance"
                  >
                    {recalcMutation.isPending ? (
                      <Loader2 className="h-3.5 w-3.5 me-2 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5 me-2" />
                    )}
                    {t("factory-staff.recalculate")}
                  </Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <FactoryEmployeeDetailSection
        activeTab={activeTab}
        employee={employee}
        exportBusy={exportBusy}
        exportStatement={exportStatement}
        formatDate={formatDate}
        fullName={fullName}
        refetchStatement={refetchStatement}
        setRequestedTab={setRequestedTab}
        showAdvancesTab={showAdvancesTab}
        showAttendanceTab={showAttendanceTab}
        statement={statement}
        statementRows={statementRows}
        stmtError={stmtError}
        stmtLoading={stmtLoading}
      />
    </div>
  );
}

function CodeSection({ employee }: { employee: Employee }) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="text-muted-foreground text-xs">{t("factory-staff.code")}</span>
      <span className="font-mono text-xs ms-auto" data-testid="text-employee-code">
        {employee.code}
      </span>
    </div>
  );
}

function EmployeeDepositWithdrawalTotals({ employee }: { employee: Employee }) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <div className="grid grid-cols-2 gap-2 text-xs text-center">
      <div>
        <div className="text-muted-foreground">{t("factory-staff.deposits")}</div>
        <div className="font-mono font-medium text-success-soft-foreground">
          <ViewUsd value={employee.totalDeposits} />
        </div>
      </div>
      <div>
        <div className="text-muted-foreground">{t("factory-staff.withdrawn")}</div>
        <div className="font-mono font-medium text-destructive-soft-foreground">
          <ViewUsd value={employee.totalWithdrawals} />
        </div>
      </div>
    </div>
  );
}

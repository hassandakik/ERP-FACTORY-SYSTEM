import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/page-state";
import { getErrorDetails } from "@shared/errorUtils";
import { Skeleton } from "@/components/ui/skeleton";
import { getAvatarColor } from "@/pages/factory/factoryworkers/utils";
import { useFactoryEmployeeDetailState } from "./useFactoryEmployeeDetailState";
import { FactoryEmployeeDetailDialogSection } from "./FactoryEmployeeDetailDialogSection";
import { FactoryEmployeeProfileCard } from "./FactoryEmployeeProfileCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

export default function FactoryEmployeeDetail() {
  const { t } = useModuleTranslation(factoryStaffCatalog);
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
    editForm,
    editOpen,
    empError,
    refetchEmployee,
    empLoading,
    employee,
    employeeId,
    formatDate,
    isDeveloper,
    navigate,
    recalcMutation,
    recordChanges,
    setEditForm,
    setEditOpen,
    statement,
    stmtLoading,
    updateMutation,
    wrapAdminAction,
  } = useFactoryEmployeeDetailState();

  if (!employeeId) return <div className="p-8 text-muted-foreground">{t("factory-staff.invalidEmployeeId")}</div>;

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
        <BackButton navigate={navigate} />
        {empError && getErrorDetails(empError).status !== 404 ? (
          <ErrorState onAction={() => void refetchEmployee()} actionLabel={t("factory-staff.tryAgain")} />
        ) : (
          <div className="flex items-center justify-center py-20 text-muted-foreground">
            {t("factory-staff.employeeNotFound")}
          </div>
        )}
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
        aria-label={t("factory-staff.backToEmployees")}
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

      {AdminDialog}
    </div>
  );
}

function BackButton({ navigate }: { navigate: ReturnType<typeof useFactoryEmployeeDetailState>["navigate"] }) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <Button
      aria-label={t("factory-staff.back")}
      variant="ghost"
      size="icon"
      onClick={() => navigate("/factory/payroll-hub?section=employees")}
    >
      <ArrowLeft className="h-4 w-4 rtl:-scale-x-100" />
    </Button>
  );
}

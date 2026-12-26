import type { InsuranceMember } from "../factoryinsurance/types";
// Extracted from ./FactoryInsurance.tsx to keep that module under the source-size cap.
import { Edit, Shield, ToggleLeft, ToggleRight, Trash2 } from "lucide-react";
import { queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { useFactoryInsuranceState } from "./useFactoryInsuranceState";
import { EmptyState, LoadingState } from "@/components/ui/page-state";
import { ViewUsd } from "@/components/ViewUsd";
import { StopRowActivation } from "@/components/StopRowActivation";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";

function InsuranceMemberActions({
  member: m,
  recordChanges,
  setDeleteMember,
  setEditMember,
  toggleMutation,
}: Pick<
  ReturnType<typeof useFactoryInsuranceState>,
  "recordChanges" | "setDeleteMember" | "setEditMember" | "toggleMutation"
> & { member: InsuranceMember }) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <>
      {recordChanges.allowed && (
        <StopRowActivation className="flex items-center justify-end gap-1">
          <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8 rounded-lg border border-border bg-slate-50/70 hover:bg-blue-100 dark:bg-slate-800/60 dark:hover:bg-slate-700"
            onClick={() => setEditMember(m)}
            title={t("factory-payroll.editMember")}
            data-testid={`button-edit-${m.id}`}
          >
            <Edit className="h-4 w-4" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8 rounded-lg border border-border bg-slate-50/70 hover:bg-blue-100 dark:bg-slate-800/60 dark:hover:bg-slate-700"
            onClick={() => toggleMutation.mutate(m)}
            disabled={toggleMutation.isPending}
            title={m.active ? t("factory-payroll.deactivate") : t("factory-payroll.activate")}
            data-testid={`button-toggle-${m.id}`}
          >
            {m.active ? (
              <ToggleRight className="h-4 w-4 text-success-soft-foreground" />
            ) : (
              <ToggleLeft className="h-4 w-4 text-muted-foreground" />
            )}
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8 rounded-lg border border-border bg-slate-50/70 hover:bg-blue-100 dark:bg-slate-800/60 dark:hover:bg-slate-700"
            onClick={() => setDeleteMember(m)}
            title={t("factory-payroll.deleteMember2")}
            data-testid={`button-delete-${m.id}`}
          >
            <Trash2 className="h-4 w-4 text-destructive" />
          </Button>
        </StopRowActivation>
      )}
    </>
  );
}

export function FactoryInsuranceCardSection({
  filteredMembers,
  formatDisplayDate,
  isError,
  isLoading,
  members,
  membersError,
  recordChanges,
  setDeleteMember,
  setEditMember,
  setStatementMember,
  toggleMutation,
}: Pick<
  ReturnType<typeof useFactoryInsuranceState>,
  | "filteredMembers"
  | "formatDisplayDate"
  | "isError"
  | "isLoading"
  | "members"
  | "membersError"
  | "recordChanges"
  | "setDeleteMember"
  | "setEditMember"
  | "setStatementMember"
  | "toggleMutation"
>) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <Card className="overflow-hidden rounded-2xl border-border bg-white shadow-sm dark:bg-[hsl(var(--factory-hue)_58%_10%)] dark:shadow-lg dark:shadow-blue-950/20">
      <CardContent className="p-0">
        {isLoading ? (
          <LoadingState className="border-0" />
        ) : isError ? (
          <div className="flex flex-col items-center justify-center py-12 text-destructive gap-2">
            <Shield className="h-10 w-10 mb-2 opacity-30" />
            <p className="text-sm font-medium">{t("factory-payroll.failedToLoadInsurance")}</p>
            <p className="text-xs text-muted-foreground max-w-xs text-center">
              {(membersError as Error)?.message || t("factory-payroll.unknownError")}
            </p>
            <RetryButton />
          </div>
        ) : filteredMembers.length === 0 ? (
          <EmptyState
            icon={Shield}
            className="border-0"
            title={
              members.length === 0
                ? t("factory-payroll.noInsuranceMembersYet")
                : t("factory-payroll.noMembersMatchYour")
            }
          />
        ) : (
          <DataTable
            minimumWidth="1140px"
            chunked
            columns={[
              {
                id: "name",
                header: t("factory-payroll.name"),
                className: "whitespace-nowrap font-semibold text-foreground",
                cell: (m) => m.name,
              },
              {
                id: "insurance",
                header: t("factory-payroll.insuranceNo"),
                className: "font-mono text-sm text-foreground",
                cell: (m) => m.insuranceNumber || "—",
              },
              {
                id: "nationality",
                header: t("factory-payroll.nationality"),
                cell: (m) => (
                  <span
                    className={
                      m.nationality
                        ? `inline-flex rounded-lg px-2.5 py-1 text-xs font-semibold ${m.nationality.toLowerCase() === "lebanese" ? "bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-200" : "bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-200"}`
                        : "text-muted-foreground"
                    }
                  >
                    {m.nationality || "—"}
                  </span>
                ),
              },
              {
                id: "position",
                header: t("factory-payroll.position"),
                className: "text-muted-foreground",
                cell: (m) => m.positionWorking || "—",
              },
              { id: "start", header: t("factory-payroll.startDate"), cell: (m) => formatDisplayDate(m.startDate) },
              {
                id: "dob",
                header: t("factory-payroll.dateOfBirth"),
                cell: (m) => (m.dob ? formatDisplayDate(m.dob) : "—"),
              },
              {
                id: "amount",
                header: t("factory-payroll.monthlyAmount"),
                numeric: true,
                className: "font-mono font-semibold text-foreground",
                cell: (m) => <ViewUsd value={parseFloat(m.amount)} />,
              },
              {
                id: "status",
                header: t("factory-payroll.status"),
                cell: (m) =>
                  m.active ? (
                    <Badge
                      variant="secondary"
                      className="gap-1.5 rounded-full border border-success-soft-border bg-success-soft px-2.5 py-1 text-success-soft-foreground"
                      data-testid={`badge-status-${m.id}`}
                    >
                      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-500" />{" "}
                      {t("factory-payroll.active")}
                    </Badge>
                  ) : (
                    <Badge
                      variant="outline"
                      className="rounded-full text-muted-foreground"
                      data-testid={`badge-status-${m.id}`}
                    >
                      {t("factory-payroll.inactive")}
                    </Badge>
                  ),
              },
              {
                id: "actions",
                header: t("factory-payroll.actions"),
                align: "end",
                phone: "actions",
                cell: (m) => (
                  <InsuranceMemberActions
                    member={m}
                    {...{ recordChanges, setDeleteMember, setEditMember, toggleMutation }}
                  />
                ),
              },
            ]}
            rows={filteredMembers}
            rowKey={(m) => m.id}
            onRowClick={(m) => setStatementMember(m)}
            rowProps={(m) => ({ "data-testid": `row-member-${m.id}` })}
          />
        )}
      </CardContent>
    </Card>
  );
}

function RetryButton() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <Button
      size="sm"
      variant="outline"
      className="mt-1"
      onClick={voidAsync(() => queryClient.invalidateQueries({ queryKey: ["/api/insurance/members"] }))}
    >
      {t("factory-payroll.retry")}
    </Button>
  );
}

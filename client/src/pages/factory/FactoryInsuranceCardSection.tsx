import type { InsuranceMember } from "./factoryinsurance/types";
// Extracted from ./FactoryInsurance.tsx to keep that module under the source-size cap.
import { Edit, Shield, ToggleLeft, ToggleRight, Trash2 } from "lucide-react";
import { queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { useFactoryInsuranceState } from "./useFactoryInsuranceState";
import { EmptyState, LoadingState } from "@/components/ui/page-state";
import { formatUsd } from "@/lib/moneyDisplay";
import { StopRowActivation } from "@/components/StopRowActivation";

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
  return (
    <>
      {recordChanges.allowed && (
        <StopRowActivation className="flex items-center justify-end gap-1">
          <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8 rounded-lg border border-slate-200 bg-slate-50/70 hover:bg-blue-100 dark:border-slate-600/70 dark:bg-slate-800/60 dark:hover:bg-slate-700"
            onClick={() => setEditMember(m)}
            title="Edit member"
            data-testid={`button-edit-${m.id}`}
          >
            <Edit className="h-4 w-4" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8 rounded-lg border border-slate-200 bg-slate-50/70 hover:bg-blue-100 dark:border-slate-600/70 dark:bg-slate-800/60 dark:hover:bg-slate-700"
            onClick={() => toggleMutation.mutate(m)}
            disabled={toggleMutation.isPending}
            title={m.active ? "Deactivate" : "Activate"}
            data-testid={`button-toggle-${m.id}`}
          >
            {m.active ? (
              <ToggleRight className="h-4 w-4 text-green-600" />
            ) : (
              <ToggleLeft className="h-4 w-4 text-muted-foreground" />
            )}
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8 rounded-lg border border-slate-200 bg-slate-50/70 hover:bg-blue-100 dark:border-slate-600/70 dark:bg-slate-800/60 dark:hover:bg-slate-700"
            onClick={() => setDeleteMember(m)}
            title="Delete member"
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
  return (
    <Card className="overflow-hidden rounded-2xl border-slate-200 bg-white shadow-sm dark:border-slate-700/70 dark:bg-[hsl(var(--factory-hue)_58%_10%)] dark:shadow-lg dark:shadow-blue-950/20">
      <CardContent className="p-0">
        {isLoading ? (
          <LoadingState className="border-0" />
        ) : isError ? (
          <div className="flex flex-col items-center justify-center py-12 text-destructive gap-2">
            <Shield className="h-10 w-10 mb-2 opacity-30" />
            <p className="text-sm font-medium">Failed to load insurance members</p>
            <p className="text-xs text-muted-foreground max-w-xs text-center">
              {(membersError as Error)?.message || "Unknown error"}
            </p>
            <Button
              size="sm"
              variant="outline"
              className="mt-1"
              onClick={() => queryClient.invalidateQueries({ queryKey: ["/api/insurance/members"] })}
            >
              Retry
            </Button>
          </div>
        ) : filteredMembers.length === 0 ? (
          <EmptyState
            icon={Shield}
            className="border-0"
            title={
              members.length === 0
                ? "No insurance members yet. Add one to get started."
                : "No members match your search."
            }
          />
        ) : (
          <DataTable
            minimumWidth="1140px"
            chunked
            columns={[
              {
                id: "name",
                header: "Name",
                className: "whitespace-nowrap font-semibold text-slate-900 dark:text-slate-100",
                cell: (m) => m.name,
              },
              {
                id: "insurance",
                header: "Insurance No.",
                className: "font-mono text-sm text-slate-700 dark:text-slate-200",
                cell: (m) => m.insuranceNumber || "—",
              },
              {
                id: "nationality",
                header: "Nationality",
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
                header: "Position",
                className: "text-muted-foreground",
                cell: (m) => m.positionWorking || "—",
              },
              { id: "start", header: "Start Date", cell: (m) => formatDisplayDate(m.startDate) },
              { id: "dob", header: "Date of Birth", cell: (m) => (m.dob ? formatDisplayDate(m.dob) : "—") },
              {
                id: "amount",
                header: "Monthly Amount",
                numeric: true,
                className: "font-mono font-semibold text-slate-900 dark:text-slate-100",
                cell: (m) => formatUsd(parseFloat(m.amount), 2),
              },
              {
                id: "status",
                header: "Status",
                cell: (m) =>
                  m.active ? (
                    <Badge
                      variant="secondary"
                      className="gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/15 dark:text-emerald-300"
                      data-testid={`badge-status-${m.id}`}
                    >
                      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Active
                    </Badge>
                  ) : (
                    <Badge
                      variant="outline"
                      className="rounded-full text-muted-foreground"
                      data-testid={`badge-status-${m.id}`}
                    >
                      Inactive
                    </Badge>
                  ),
              },
              {
                id: "actions",
                header: "Actions",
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

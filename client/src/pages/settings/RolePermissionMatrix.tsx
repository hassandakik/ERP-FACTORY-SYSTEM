import { AlertTriangle, Check, RotateCcw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { LoadingState } from "@/components/ui/page-state";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { matrixActions, ruleKey } from "./rolePermissionMatrixModel";
import type { AccessControlAction } from "@shared/accessControlV2";
import { RolePermissionMatrixFilters, describeAction } from "./RolePermissionMatrixFilters";
import { useRolePermissionMatrixDraft } from "./useRolePermissionMatrixDraft";
import { useRolePermissionMatrixRoles } from "./useRolePermissionMatrixRoles";
import { useRolePermissionMatrixSave, errorText, MAX_BATCH } from "./useRolePermissionMatrixSave";
import { useRolePermissionMatrixCellEditing } from "./useRolePermissionMatrixCellEditing";
import { RolePermissionMatrixTable } from "./RolePermissionMatrixTable";

/** Phase 4 is a staging editor, not an active authorization screen. */
export function RolePermissionMatrix() {
  const draftState = useRolePermissionMatrixDraft();
  const {
    selectedCompany,
    companyId,
    queryClient,
    role,
    setRole,
    group,
    setGroup,
    search,
    setSearch,
    bulkAction,
    setBulkAction,
    draft,
    setDraft,
    reason,
    setReason,
    showReview,
    setShowReview,
    notice,
    setNotice,
    catalog,
  } = draftState;
  const roleData = useRolePermissionMatrixRoles({
    companyId,
    catalog,
    role,
    setDraft,
    setShowReview,
    setReason,
    draft,
  });
  const { roles, saved, changes } = roleData;
  const saveState = useRolePermissionMatrixSave({
    group,
    search,
    companyId,
    catalog,
    reason,
    role,
    setShowReview,
    setNotice,
    queryClient,
    roles,
    changes,
  });
  const { visibleResources, companyMatches, canSave, mutation } = saveState;

  const cellEditing = useRolePermissionMatrixCellEditing({ role, setDraft, visibleResources });
  const { setCell, bulkSet } = cellEditing;

  return (
    <Card className="min-w-0 border-border shadow-sm">
      <CardHeader className="space-y-2 px-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-primary" aria-hidden="true" />
          <CardTitle className="text-lg">Role Templates — Permission Control Center</CardTitle>
          <Badge variant="warning">Shadow mode</Badge>
        </div>
        <CardDescription>
          Stage role permissions for this company. These rules do not grant or revoke live ERP or Factory access.
          Current company: {selectedCompany?.name ?? "None selected"}.
        </CardDescription>
      </CardHeader>
      <CardContent className="min-w-0 space-y-4 px-3 sm:px-6">
        {!companyId && (
          <p role="alert" className="text-sm text-destructive">
            Select a company before editing permissions.
          </p>
        )}
        {catalog.isError && (
          <p role="alert" className="text-sm text-destructive">
            {errorText(catalog.error)}
          </p>
        )}
        {roles.isError && (
          <p role="alert" className="text-sm text-destructive">
            {errorText(roles.error)}. The separate database migration must be reviewed and applied before this editor
            can load.
          </p>
        )}
        {roles.data && catalog.data && !companyMatches && (
          <p role="alert" className="text-sm text-destructive">
            Active company mismatch. Switch companies again before editing permissions.
          </p>
        )}
        {notice && (
          <p role="status" className="rounded-md border p-3 text-sm">
            {notice}
          </p>
        )}
        {companyId && (catalog.isLoading || roles.isLoading) && <LoadingState title="Loading role permissions…" />}
        <RolePermissionMatrixFilters
          role={role}
          setRole={setRole}
          catalog={catalog}
          group={group}
          setGroup={setGroup}
          search={search}
          setSearch={setSearch}
        />
        {roles.data && companyMatches && (
          <>
            <div className="min-w-0 space-y-3 rounded-xl border bg-muted/20 p-3 text-sm">
              <RoleMatrixStats
                revision={roles.data.revision}
                assignedUsers={roles.data.impactCounts?.[role] ?? 0}
                changes={changes.length}
              />
              <div className="flex min-w-0 flex-wrap items-center gap-2 border-t pt-3 [&_button]:min-h-11">
                <Select
                  value={bulkAction}
                  onValueChange={(value) => setBulkAction(value as AccessControlAction | "all")}
                >
                  <SelectTrigger className="h-11 w-full sm:w-[180px]" aria-label="Bulk action column">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All actions</SelectItem>
                    {matrixActions.map((action) => (
                      <SelectItem key={action} value={action}>
                        {describeAction(action)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => bulkSet("deny", bulkAction === "all" ? undefined : bulkAction)}
                  disabled={mutation.isPending}
                >
                  Deny visible
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => bulkSet("inherit", bulkAction === "all" ? undefined : bulkAction)}
                  disabled={mutation.isPending}
                >
                  Inherit visible
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => bulkSet("allow", bulkAction === "all" ? undefined : bulkAction)}
                  disabled={mutation.isPending}
                >
                  Allow safe visible
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setDraft(new Map(saved))}
                  disabled={mutation.isPending}
                >
                  <RotateCcw className="me-1 h-4 w-4" /> Reset
                </Button>
              </div>
            </div>
            <RolePermissionMatrixTable
              visibleResources={visibleResources}
              draft={draft}
              saved={saved}
              mutation={mutation}
              setCell={setCell}
              role={role}
            />
            <div className="space-y-2">
              <label htmlFor="role-change-reason" className="text-sm font-medium">
                Reason for permission change (required)
              </label>
              <Input
                id="role-change-reason"
                value={reason}
                maxLength={500}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Explain the proposed permission changes"
              />
              <p className="text-xs text-muted-foreground">
                Preview before saving. Changes are versioned and audited in shadow storage only.
              </p>
              {changes.length > MAX_BATCH && (
                <p role="alert" className="text-sm text-destructive">
                  Too many changes: save at most 100 per batch.
                </p>
              )}
              <Button
                className="min-h-11 w-full sm:w-auto"
                disabled={!canSave || mutation.isPending}
                onClick={() => setShowReview(true)}
              >
                Review {changes.length} changes
              </Button>
            </div>
          </>
        )}
        <Dialog open={showReview} onOpenChange={setShowReview}>
          <DialogContent className="max-h-[90dvh] max-w-xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Review shadow permission changes</DialogTitle>
              <DialogDescription>
                Company: {selectedCompany?.name} · Role: {role} · Revision: {roles.data?.revision}. Nothing here
                activates live permissions.
              </DialogDescription>
            </DialogHeader>
            <div className="max-h-56 min-w-0 overflow-auto rounded-lg border p-3 text-sm [overflow-wrap:anywhere]">
              {changes.map((change) => (
                <div key={ruleKey(change.resource, change.action)} className="border-b py-2 last:border-0">
                  {change.resource} / {describeAction(change.action)}:{" "}
                  <strong>
                    {saved.get(ruleKey(change.resource, change.action)) ?? "inherit"} → {change.decision}
                  </strong>
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              {roles.data?.impactCounts?.[role] ?? 0} company users are currently assigned this role. This is a role
              impact estimate, not a calculation of effective access or production authorization.
            </p>
            <p className="break-words text-sm text-muted-foreground">Reason: {reason}</p>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowReview(false)} disabled={mutation.isPending}>
                Cancel
              </Button>
              <Button
                disabled={!canSave || mutation.isPending}
                onClick={() => {
                  if (!roles.data) return;
                  mutation.mutate({ changes, reason: reason.trim(), expectedRevision: roles.data.revision });
                }}
              >
                {mutation.isPending ? (
                  "Saving..."
                ) : (
                  <>
                    <Check className="me-1 h-4 w-4" /> Save shadow rules
                  </>
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <ShadowPermissionDisclaimer />
      </CardContent>
    </Card>
  );
}

function RoleMatrixStats({
  revision,
  assignedUsers,
  changes,
}: {
  revision: string | number;
  assignedUsers: number;
  changes: number;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {[
        ["Policy revision", revision],
        ["Assigned users", assignedUsers],
        ["Unsaved changes", changes],
        ["Maximum per save", MAX_BATCH],
      ].map(([label, value]) => (
        <div key={label} className="min-w-0 rounded-lg border bg-card p-2.5">
          <span className="block text-xs text-muted-foreground">{label}</span>
          <strong className="block break-words text-lg tabular-nums">{value}</strong>
        </div>
      ))}
    </div>
  );
}

function ShadowPermissionDisclaimer() {
  return (
    <p className="flex items-start gap-2 text-xs text-muted-foreground">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      Existing permissions remain authoritative. Admin and Developer templates are system locked. Inherited means no V2
      override, not unconditional access.
    </p>
  );
}

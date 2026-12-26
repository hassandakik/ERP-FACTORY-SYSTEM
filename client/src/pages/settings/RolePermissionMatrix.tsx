import { ErrorText } from "@/components/error-help/ErrorText";
import { RoleMatrixStats } from "./RoleMatrixStats";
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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsUsersCatalog } from "@/i18n/catalog/settings-users";

/** Title of the matrix with the company it belongs to. */
function RolePermissionHeading({ selectedCompany }: { selectedCompany: { name: string } | null }) {
  const { t, tNode } = useModuleTranslation(settingsUsersCatalog);
  return (
    <CardHeader className="space-y-2 px-3 sm:px-6">
      <div className="flex flex-wrap items-center gap-2">
        <ShieldCheck className="h-5 w-5 text-primary" aria-hidden="true" />
        <CardTitle className="text-lg">{t("settings-users.roleTemplatesPermissionControl")}</CardTitle>
        <Badge variant="warning">{t("settings-users.shadowMode")}</Badge>
      </div>
      <CardDescription>
        {tNode("settings-users.stageRolePermissionsFor", {
          name: selectedCompany?.name ?? t("settings-users.noneSelected"),
        })}
      </CardDescription>
    </CardHeader>
  );
}

/** Phase 4 is a staging editor, not an active authorization screen. */
export function RolePermissionMatrix() {
  const { t, tNode } = useModuleTranslation(settingsUsersCatalog);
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
  const renderDialogDescription = () => (
    <DialogContent className="max-h-[90dvh] max-w-xl overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{t("settings-users.reviewShadowPermissionChanges")}</DialogTitle>
        <DialogDescription>
          {tNode("settings-users.companyRoleRevisionNothing", {
            name: selectedCompany?.name,
            role,
            revision: roles.data?.revision,
          })}
        </DialogDescription>
      </DialogHeader>
      <div className="max-h-56 min-w-0 overflow-auto rounded-lg border p-3 text-sm [overflow-wrap:anywhere]">
        {changes.map((change) => (
          <div key={ruleKey(change.resource, change.action)} className="border-b py-2 last:border-0">
            {change.resource} / {describeAction(change.action)}:{" "}
            <strong>
              {saved.get(ruleKey(change.resource, change.action)) ?? t("settings-users.inherit")} → {change.decision}
            </strong>
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {tNode("settings-users.companyUsersAreCurrently", { impactCounts: roles.data?.impactCounts?.[role] ?? 0 })}
      </p>
      <p className="break-words text-sm text-muted-foreground">{tNode("settings-users.reason", { reason })}</p>
      <DialogFooter>
        <Button variant="outline" onClick={() => setShowReview(false)} disabled={mutation.isPending}>
          {t("settings-users.cancel")}
        </Button>
        <Button
          disabled={!canSave || mutation.isPending}
          onClick={() => {
            if (!roles.data) return;
            mutation.mutate({ changes, reason: reason.trim(), expectedRevision: roles.data.revision });
          }}
        >
          {mutation.isPending ? (
            t("settings-users.saving")
          ) : (
            <>
              <Check className="me-1 h-4 w-4" /> {t("settings-users.saveShadowRules")}
            </>
          )}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
  const renderButton = () => (
    <div className="space-y-2">
      <label htmlFor="role-change-reason" className="text-sm font-medium">
        {t("settings-users.reasonForPermissionChange")}
      </label>
      <Input
        id="role-change-reason"
        value={reason}
        maxLength={500}
        onChange={(event) => setReason(event.target.value)}
        placeholder={t("settings-users.explainTheProposedPermission")}
      />
      <p className="text-xs text-muted-foreground">{t("settings-users.previewBeforeSavingChanges")}</p>
      {changes.length > MAX_BATCH && (
        <ErrorText role="alert" className="text-sm text-destructive">
          {t("settings-users.tooManyChangesSave")}
        </ErrorText>
      )}
      <Button
        className="min-h-11 w-full sm:w-auto"
        disabled={!canSave || mutation.isPending}
        onClick={() => setShowReview(true)}
      >
        {tNode("settings-users.reviewChanges", { count: changes.length })}
      </Button>
    </div>
  );
  return (
    <Card className="min-w-0 border-border shadow-sm">
      <RolePermissionHeading selectedCompany={selectedCompany} />
      <CardContent className="min-w-0 space-y-4 px-3 sm:px-6">
        {!companyId && (
          <ErrorText role="alert" className="text-sm text-destructive">
            {t("settings-users.selectACompanyBefore")}
          </ErrorText>
        )}
        {catalog.isError && (
          <ErrorText role="alert" className="text-sm text-destructive">
            {errorText(catalog.error)}
          </ErrorText>
        )}
        {roles.isError && (
          <ErrorText role="alert" className="text-sm text-destructive">
            {tNode("settings-users.theSeparateDatabaseMigration", { errorText: errorText(roles.error) })}
          </ErrorText>
        )}
        {roles.data && catalog.data && !companyMatches && (
          <ErrorText role="alert" className="text-sm text-destructive">
            {t("settings-users.activeCompanyMismatchSwitch")}
          </ErrorText>
        )}
        {notice && (
          <p role="status" className="rounded-md border p-3 text-sm">
            {notice}
          </p>
        )}
        {companyId && (catalog.isLoading || roles.isLoading) && (
          <LoadingState title={t("settings-users.loadingRolePermissions")} />
        )}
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
                  <SelectTrigger className="h-11 w-full sm:w-[180px]" aria-label={t("settings-users.bulkActionColumn")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("settings-users.allActions")}</SelectItem>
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
                  {t("settings-users.denyVisible")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => bulkSet("inherit", bulkAction === "all" ? undefined : bulkAction)}
                  disabled={mutation.isPending}
                >
                  {t("settings-users.inheritVisible")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => bulkSet("allow", bulkAction === "all" ? undefined : bulkAction)}
                  disabled={mutation.isPending}
                >
                  {t("settings-users.allowSafeVisible")}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setDraft(new Map(saved))}
                  disabled={mutation.isPending}
                >
                  <RotateCcw className="me-1 h-4 w-4" /> {t("settings-users.reset")}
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
            {renderButton()}
          </>
        )}
        <Dialog open={showReview} onOpenChange={setShowReview}>
          {renderDialogDescription()}
        </Dialog>
        <ShadowPermissionDisclaimer />
      </CardContent>
    </Card>
  );
}

function ShadowPermissionDisclaimer() {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  return (
    <p className="flex items-start gap-2 text-xs text-muted-foreground">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      {t("settings-users.existingPermissionsRemainAutho")}
    </p>
  );
}

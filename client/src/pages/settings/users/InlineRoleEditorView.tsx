import { ErrorText } from "@/components/error-help/ErrorText";
// Extracted from ./InlineRoleEditor.tsx to keep that module under the source-size cap.
import type { RolePreset } from "./InlineRoleEditorROLE_PRESETS";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RoleNumberField } from "./RoleNumberField";
import { SettingSwitchRow } from "../SettingSwitchRow";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Check, X, Zap } from "lucide-react";
import { ConfirmPasswordDialog, PermissionSummaryCard } from "./InlineRoleEditorSections";
import { CREATE_ONLY_ROLE, type InlineRoleEditorProps } from "./InlineRoleEditorROLE_PRESETS";
import { useInlineRoleEditorState } from "./useInlineRoleEditorState";
import { InlineRoleEditorContent } from "./InlineRoleEditorContent";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsUsersCatalog } from "@/i18n/catalog/settings-users";

/** Fills in the rights of a common role. */
function QuickPresetButtons({
  activePresets,
  applyPreset,
}: {
  activePresets: RolePreset[];
  applyPreset: (values: RolePreset["values"]) => void;
}) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  return (
    <div className="min-w-0 space-y-1.5">
      <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <Zap className="h-3 w-3" />
        <span className="font-semibold uppercase tracking-wide">{t("settings-users.quickPresets")}</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {activePresets.map((preset) => (
          <Button
            key={preset.label}
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11 px-3 text-sm"
            onClick={() => applyPreset(preset.values)}
            data-testid={`button-preset-${preset.label.toLowerCase().replace(/\s+/g, "-")}`}
          >
            {preset.label}
          </Button>
        ))}
      </div>
    </div>
  );
}

export function InlineRoleEditor({ userId, companies, editingRole, onClose, onSaved }: InlineRoleEditorProps) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  const {
    isEditing,
    companyId,
    setCompanyId,
    outsideActiveCompany,
    role,
    setRole,
    setAssignedLocationId,
    setSelectedLocationIds,
    selectedLocationIds,
    setLocationCashAccounts,
    locationCashAccounts,
    posStation,
    setPosStation,
    setDaybookEditDays,
    daybookEditDays,
    setCanSellNegativeStock,
    canSellNegativeStock,
    posViewOnly,
    setPosViewOnly,
    canAccessCustomers,
    setCanAccessCustomers,
    setCanDeleteRecords,
    canDeleteRecords,
    confirmPasswordOpen,
    setConfirmPasswordOpen,
    isPOS,
    isTester,
    isCreateOnly,
    roleOptions,
    handleSave,
    applyPreset,
    activePresets,
    locations,
    cashAccounts,
    saveMutation,
  } = useInlineRoleEditorState({ userId, companies, editingRole, onSaved });

  const renderButton = () => (
    <Button
      type="button"
      size="sm"
      onClick={handleSave}
      disabled={
        saveMutation.isPending || outsideActiveCompany || (isPOS && selectedLocationIds.length === 0 && !posViewOnly)
      }
      data-testid="button-save-role"
    >
      <Check className="h-3.5 w-3.5 me-1" />
      {saveMutation.isPending
        ? t("settings-users.saving")
        : isEditing
          ? t("settings-users.saveChanges")
          : t("settings-users.addRole")}
    </Button>
  );
  return (
    <div
      className="min-w-0 space-y-4 rounded-xl border border-primary/30 bg-card p-3 sm:p-4"
      data-testid="inline-role-editor"
    >
      <p className="text-base font-semibold">
        {isEditing ? t("settings-users.editRole") : t("settings-users.addRole")}
      </p>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="role-company" className="text-sm">
            {t("settings-users.company")}
          </Label>
          <Select value={companyId.toString()} onValueChange={(v) => setCompanyId(parseInt(v))} disabled={isEditing}>
            <SelectTrigger id="role-company" className="h-11 text-base sm:text-sm" data-testid="select-role-company">
              <SelectValue placeholder={t("settings-users.selectCompany")} />
            </SelectTrigger>
            <SelectContent>
              {companies.map((c) => (
                <SelectItem key={c.id} value={c.id.toString()}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="role-type" className="text-sm">
            {t("settings-users.role")}
          </Label>
          <Select
            value={role}
            onValueChange={(v) => {
              setRole(v);
              if (v === "View Only" || v === CREATE_ONLY_ROLE) {
                setCanDeleteRecords(false);
                setCanSellNegativeStock(false);
                setDaybookEditDays(0);
              }
              setSelectedLocationIds([]);
              setLocationCashAccounts({});
            }}
          >
            <SelectTrigger id="role-type" className="h-11 text-base sm:text-sm" data-testid="select-role-type">
              <SelectValue placeholder={t("settings-users.selectRole")} />
            </SelectTrigger>
            <SelectContent>
              {roleOptions.map((r) => (
                <SelectItem key={r} value={r}>
                  {r === "View Only" ? t("settings-users.viewOnlyErpFactory") : r}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <RoleEditorNotices {...{ role, isCreateOnly, outsideActiveCompany, isTester }} />

      {isPOS && (
        <InlineRoleEditorContent
          canAccessCustomers={canAccessCustomers}
          canSellNegativeStock={canSellNegativeStock}
          cashAccounts={cashAccounts}
          daybookEditDays={daybookEditDays}
          locationCashAccounts={locationCashAccounts}
          locations={locations}
          posStation={posStation}
          posViewOnly={posViewOnly}
          selectedLocationIds={selectedLocationIds}
          setAssignedLocationId={setAssignedLocationId}
          setCanAccessCustomers={setCanAccessCustomers}
          setCanSellNegativeStock={setCanSellNegativeStock}
          setDaybookEditDays={setDaybookEditDays}
          setLocationCashAccounts={setLocationCashAccounts}
          setPosStation={setPosStation}
          setPosViewOnly={setPosViewOnly}
          setSelectedLocationIds={setSelectedLocationIds}
        />
      )}

      {canManageCompany(isPOS, role) && (
        <RoleNumberField
          id="role-daybook-days"
          label={t("settings-users.daybookEditDays2")}
          min={0}
          placeholder={t("settings-users.t0TodayOnly")}
          value={daybookEditDays}
          onChange={(days) => setDaybookEditDays(days || 0)}
          data-testid="input-daybook-edit-days"
        >
          {hasRolePermission(role, "company.owner")
            ? t("settings-users.howManyPastDays")
            : t("settings-users.howManyPastDays2")}
        </RoleNumberField>
      )}

      {(hasRolePermission(role, "company.manager") || isTester) && (
        <SettingSwitchRow
          id="role-can-delete"
          label={t("settings-users.allowDeleteVoidArchive")}
          className="rounded-lg border border-border/60 bg-background p-3"
          checked={canDeleteRecords}
          onCheckedChange={setCanDeleteRecords}
          data-testid="switch-can-delete-records"
        >
          {t("settings-users.whenEnabledThisUser")}
        </SettingSwitchRow>
      )}

      {activePresets.length > 0 && <QuickPresetButtons activePresets={activePresets} applyPreset={applyPreset} />}

      <PermissionSummaryCard
        role={role}
        canDeleteRecords={canDeleteRecords}
        canSellNegativeStock={canSellNegativeStock}
        canAccessCustomers={isPOS ? canAccessCustomers : Boolean(editingRole?.canAccessCustomers)}
        daybookEditDays={daybookEditDays}
      />
      <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3 [&_button]:min-h-11">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onClose}
          disabled={saveMutation.isPending}
          data-testid="button-cancel-role"
        >
          <X className="h-3.5 w-3.5 me-1" />
          {t("settings-users.cancel")}
        </Button>
        {renderButton()}
      </div>

      <ConfirmPasswordDialog
        open={confirmPasswordOpen}
        onClose={() => setConfirmPasswordOpen(false)}
        onConfirmed={() => {
          setConfirmPasswordOpen(false);
          saveMutation.mutate();
        }}
        action={
          hasRolePermission(role, "company.admin")
            ? t("settings-users.grantAdminAccess")
            : t("settings-users.enableDeletePermissions")
        }
        description={
          hasRolePermission(role, "company.admin")
            ? t("settings-users.adminRoleGrantsFull")
            : t("settings-users.deletePermissionAllowsThis")
        }
      />
    </div>
  );
}

function RoleEditorNotices({
  role,
  isCreateOnly,
  outsideActiveCompany,
  isTester,
}: Pick<ReturnType<typeof useInlineRoleEditorState>, "role" | "isCreateOnly" | "outsideActiveCompany" | "isTester">) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  return (
    <>
      {" "}
      {hasRolePermission(role, "restricted.view_only") && (
        <p className="text-sm text-muted-foreground" data-testid="view-only-erp-factory-description">
          {t("settings-users.readOnlyAccessFor")}
        </p>
      )}
      {isCreateOnly && (
        <p className="text-sm text-muted-foreground" data-testid="create-only-role-description">
          {t("settings-users.canBrowseCompanyData")}
        </p>
      )}
      {outsideActiveCompany && (
        <ErrorText
          className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
          role="alert"
          data-testid="role-company-scope-warning"
        >
          {t("settings-users.switchToThisCompany")}
        </ErrorText>
      )}
      {isTester && <p className="text-sm text-muted-foreground">{t("settings-users.erpTesterCanBe")}</p>}
    </>
  );
}

function canManageCompany(isPOS: boolean, role: string) {
  return (
    !isPOS &&
    (hasRolePermission(role, "company.manager") ||
      hasRolePermission(role, "company.owner") ||
      hasRolePermission(role, "company.normal_user"))
  );
}

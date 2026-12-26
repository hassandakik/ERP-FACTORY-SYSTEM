import { useState } from "react";
import { User, Trash2, X, KeyRound, Lock } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SettingSwitchRow } from "../SettingSwitchRow";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { UserRolesCard } from "./UserRolesCard";
import { AdvancedRestrictions } from "./AdvancedRestrictions";
import { IndividualAccessCard } from "./IndividualAccessCard";
import type { SettingsUserRow } from "../settingsTypes";
import type { Company } from "@shared/schema";
import { ResetTwoFactorButton } from "./ResetTwoFactorButton";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsUsersCatalog } from "@/i18n/catalog/settings-users";

interface UserManagementFormProps {
  user: SettingsUserRow;
  username: string;
  setUsername: (v: string) => void;
  displayName: string;
  setDisplayName: (v: string) => void;
  newPassword: string;
  setNewPassword: (v: string) => void;
  hasErpAccess: boolean;
  setHasErpAccess: (v: boolean) => void;
  hasFactoryAccess: boolean;
  setHasFactoryAccess: (v: boolean) => void;
  isPrivileged: boolean;
  isViewOnly: boolean;
  accessLabel: string;
  companies: Company[];
  setConfirmDelete: (v: boolean) => void;
  pageAccess: Set<string>;
  hiddenCostFields: string[];
  hiddenErpCostFields: string[];
  setPageAccess: React.Dispatch<React.SetStateAction<Set<string>>>;
  setHiddenCostFields: React.Dispatch<React.SetStateAction<string[]>>;
  setHiddenErpCostFields: React.Dispatch<React.SetStateAction<string[]>>;
  openTabGroups: Set<string>;
  toggleTabGroup: (group: string) => void;
}

export function UserManagementForm({
  user,
  username,
  setUsername,
  displayName,
  setDisplayName,
  newPassword,
  setNewPassword,
  hasErpAccess,
  setHasErpAccess,
  hasFactoryAccess,
  setHasFactoryAccess,
  isPrivileged,
  isViewOnly,
  accessLabel,
  companies,
  setConfirmDelete,
  pageAccess,
  hiddenCostFields,
  hiddenErpCostFields,
  setPageAccess,
  setHiddenCostFields,
  setHiddenErpCostFields,
  openTabGroups,
  toggleTabGroup,
}: UserManagementFormProps) {
  const { t, tNode } = useModuleTranslation(settingsUsersCatalog);
  return (
    <div className="px-4 py-4 space-y-4 pb-6 sm:px-6">
      {/* Card 1: Account */}
      <UserAccountCard
        user={user}
        username={username}
        setUsername={setUsername}
        displayName={displayName}
        setDisplayName={setDisplayName}
        newPassword={newPassword}
        setNewPassword={setNewPassword}
        isPrivileged={isPrivileged}
        setConfirmDelete={setConfirmDelete}
      />

      {/* Card 2: App Access */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <Lock className="h-4 w-4" />
            {t("settings-users.appAccess")}
            <Badge variant="secondary" className="ms-auto text-xs font-normal">
              {accessLabel}
            </Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {isPrivileged ? (
            <p className="text-xs text-muted-foreground rounded-md bg-muted/40 px-3 py-2.5">
              {tNode("settings-users.accessIsUnrestrictedIn", { role: <strong>{user.role}</strong> })}
            </p>
          ) : (
            <>
              {isViewOnly && (
                <p className="text-xs rounded-md bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 px-3 py-2.5 text-sky-700 dark:text-sky-300">
                  {t("settings-users.thisUserCanOnly")}
                </p>
              )}
              <AppAccessSwitches
                hasErpAccess={hasErpAccess}
                setHasErpAccess={setHasErpAccess}
                hasFactoryAccess={hasFactoryAccess}
                setHasFactoryAccess={setHasFactoryAccess}
              />
            </>
          )}
        </CardContent>
      </Card>

      {/* Card 3: Company Roles — inline editing, no modal */}
      <UserRolesCard userId={user?.id} companies={companies} />

      {/* Card 4: Advanced Restrictions */}
      <AdvancedRestrictions
        user={user}
        setHasErpAccess={setHasErpAccess}
        setHasFactoryAccess={setHasFactoryAccess}
        isPrivileged={isPrivileged}
        isViewOnly={isViewOnly}
        hasFactoryAccess={hasFactoryAccess}
        hasErpAccess={hasErpAccess}
        pageAccess={pageAccess}
        hiddenCostFields={hiddenCostFields}
        hiddenErpCostFields={hiddenErpCostFields}
        setPageAccess={setPageAccess}
        setHiddenCostFields={setHiddenCostFields}
        setHiddenErpCostFields={setHiddenErpCostFields}
        openTabGroups={openTabGroups}
        toggleTabGroup={toggleTabGroup}
      />
      {/* Card 5: Individual Access — per-person Allow / Deny on any role permission */}
      <IndividualAccessCard userId={user?.id} />
    </div>
  );
}

/** ERP and Factory app toggles, shared by the View Only and the normal layout. */
function AppAccessSwitches(props: {
  hasErpAccess: boolean;
  setHasErpAccess: (value: boolean) => void;
  hasFactoryAccess: boolean;
  setHasFactoryAccess: (value: boolean) => void;
}) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <SettingSwitchRow
        id="drawer-erp-access"
        label="ERP"
        className="rounded-md border p-3"
        checked={props.hasErpAccess}
        onCheckedChange={props.setHasErpAccess}
        data-testid="switch-drawer-erp-access"
      >
        {t("settings-users.accountingSales")}
      </SettingSwitchRow>
      <SettingSwitchRow
        id="drawer-factory-access"
        label={t("settings-users.factory")}
        className="rounded-md border p-3"
        checked={props.hasFactoryAccess}
        onCheckedChange={props.setHasFactoryAccess}
        data-testid="switch-drawer-factory-access"
      >
        {t("settings-users.productionBales")}
      </SettingSwitchRow>
    </div>
  );
}

function AccountField({
  id,
  label,
  value,
  onChange,
  placeholder,
  children,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs" htmlFor={`drawer-${id}`}>
        {label}
      </Label>
      <Input
        id={`drawer-${id}`}
        data-testid={`input-drawer-${id}`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
      {children}
    </div>
  );
}

function UserAccountCard({
  user,
  username,
  setUsername,
  displayName,
  setDisplayName,
  newPassword,
  setNewPassword,
  isPrivileged,
  setConfirmDelete,
}: Pick<
  UserManagementFormProps,
  | "user"
  | "username"
  | "setUsername"
  | "displayName"
  | "setDisplayName"
  | "newPassword"
  | "setNewPassword"
  | "isPrivileged"
  | "setConfirmDelete"
>) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-semibold flex items-center gap-2">
          <User className="h-4 w-4" />
          {t("settings-users.account")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <AccountField id="username" label={t("settings-users.username")} value={username} onChange={setUsername}>
            {username !== user.username && (
              <p className="text-xs text-muted-foreground">{t("settings-users.willChangeOnSave")}</p>
            )}
          </AccountField>
          <AccountField
            id="display-name"
            label={t("settings-users.displayName")}
            value={displayName}
            onChange={setDisplayName}
            placeholder={t("settings-users.optionalFriendlyName")}
          />
        </div>

        <div className="flex flex-wrap items-start gap-2">
          <UserPasswordReset newPassword={newPassword} setNewPassword={setNewPassword} />
          <ResetTwoFactorButton userId={user.id} username={user.username} />
        </div>

        {!isPrivileged && (
          <div className="pt-1">
            <Button
              variant="ghost"
              size="sm"
              className="text-destructive gap-2"
              onClick={() => setConfirmDelete(true)}
              data-testid="button-delete-user"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t("settings-users.removeUser")}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function UserPasswordReset({
  newPassword,
  setNewPassword,
}: Pick<UserManagementFormProps, "newPassword" | "setNewPassword">) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  const [showPasswordReset, setShowPasswordReset] = useState(false);
  return showPasswordReset ? (
    <div className="space-y-1.5">
      <Label className="text-xs" htmlFor="drawer-new-password">
        {t("settings-users.newPassword")}
      </Label>
      <div className="flex gap-2">
        <Input
          type="password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          placeholder={t("settings-users.enterNewPassword")}
          id="drawer-new-password"
          data-testid="input-drawer-new-password"
        />
        <Button
          aria-label={t("settings-users.cancel")}
          variant="outline"
          size="icon"
          onClick={() => {
            setNewPassword("");
            setShowPasswordReset(false);
          }}
          data-testid="button-cancel-password-reset"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>
    </div>
  ) : (
    <Button
      variant="outline"
      size="sm"
      className="gap-2"
      onClick={() => setShowPasswordReset(true)}
      data-testid="button-show-password-reset"
    >
      <KeyRound className="h-3.5 w-3.5" />
      {t("settings-users.resetPassword")}
    </Button>
  );
}

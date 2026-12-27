import { codeLabel } from "@/components/CodeLabel";
// Extracted from ./RolePermissionMatrix.tsx
import { SearchField } from "@/components/ui/search-field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsUsersCatalog, settingsUsersText, type SettingsUsersMessageKey } from "@/i18n/catalog/settings-users";

export type Catalog = { companyId: number; editableRoles: string[]; mode: string; enforced: boolean };

const ACTION_TEXT: Partial<Record<string, SettingsUsersMessageKey>> = {
  view: "settings-users.action.view",
  create: "settings-users.action.create",
  edit: "settings-users.action.edit",
  delete: "settings-users.action.delete",
  approve: "settings-users.action.approve",
  finalize: "settings-users.action.finalize",
  void: "settings-users.action.void",
  import: "settings-users.action.import",
  export: "settings-users.action.export",
  manage_settings: "settings-users.action.manageSettings",
  manage_users: "settings-users.action.manageUsers",
  repair: "settings-users.action.repair",
  reverse: "settings-users.action.reverse",
};

export function describeAction(action: string): string {
  const key = ACTION_TEXT[action];
  return key ? settingsUsersText(key) : codeLabel(action);
}

const groups = ["erp", "factory", "retail", "properties", "system"] as const;

export function RolePermissionMatrixFilters({
  role,
  setRole,
  catalog,
  group,
  setGroup,
  search,
  setSearch,
}: {
  role: string;
  setRole: Dispatch<SetStateAction<string>>;
  catalog: UseQueryResult<Catalog, Error>;
  group: string;
  setGroup: Dispatch<SetStateAction<string>>;
  search: string;
  setSearch: Dispatch<SetStateAction<string>>;
}) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  return (
    <div className="grid min-w-0 gap-3 rounded-xl border bg-card p-3 sm:grid-cols-2 lg:grid-cols-3">
      <label className="grid min-w-0 gap-1.5 text-sm font-medium">
        {t("settings-users.roleTemplate")}
        <Select value={role} onValueChange={setRole} disabled={!catalog.data}>
          <SelectTrigger className="h-11" aria-label={t("settings-users.roleTemplate")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(catalog.data?.editableRoles ?? []).map((value) => (
              <SelectItem key={value} value={value}>
                {value}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>
      <label className="grid min-w-0 gap-1.5 text-sm font-medium">
        {t("settings-users.module")}
        <Select value={group} onValueChange={setGroup}>
          <SelectTrigger className="h-11" aria-label={t("settings-users.module")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("settings-users.allModules")}</SelectItem>
            {groups.map((value) => (
              <SelectItem key={value} value={value}>
                {describeAction(value)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>
      <label className="grid min-w-0 gap-1.5 text-sm font-medium">
        {t("settings-users.searchResources")}
        <SearchField
          value={search}
          onValueChange={setSearch}
          placeholder={t("settings-users.searchModulePageAction")}
          aria-label={t("settings-users.searchResources")}
        />
      </label>
    </div>
  );
}

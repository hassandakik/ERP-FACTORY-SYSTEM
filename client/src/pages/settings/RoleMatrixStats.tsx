import { settingsUsersCatalog } from "@/i18n/catalog/settings-users";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { MAX_BATCH } from "./useRolePermissionMatrixSave";

export function RoleMatrixStats({
  revision,
  assignedUsers,
  changes,
}: {
  revision: string | number;
  assignedUsers: number;
  changes: number;
}) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {[
        [t("settings-users.policyRevision"), revision],
        [t("settings-users.assignedUsers"), assignedUsers],
        [t("settings-users.unsavedChangesCount"), changes],
        [t("settings-users.maximumPerSave"), MAX_BATCH],
      ].map(([label, value]) => (
        <div key={label} className="min-w-0 rounded-lg border bg-card p-2.5">
          <span className="block text-xs text-muted-foreground">{label}</span>
          <strong className="block break-words text-lg tabular-nums">{value}</strong>
        </div>
      ))}
    </div>
  );
}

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

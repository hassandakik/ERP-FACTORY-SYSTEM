// Extracted from ./RolePermissionMatrix.tsx
import { canStageRoleDecision, matrixActions, readableResource, ruleKey } from "./rolePermissionMatrixModel";
import type { AccessDecision } from "@shared/accessControlV2";
import { describeAction } from "./RolePermissionMatrixFilters";
import type { useRolePermissionMatrixSave } from "./useRolePermissionMatrixSave";
import type { useRolePermissionMatrixDraft } from "./useRolePermissionMatrixDraft";
import type { useRolePermissionMatrixRoles } from "./useRolePermissionMatrixRoles";
import type { useRolePermissionMatrixCellEditing } from "./useRolePermissionMatrixCellEditing";

export function RolePermissionMatrixTable({
  visibleResources,
  draft,
  saved,
  mutation,
  setCell,
  role,
}: {
  visibleResources: ReturnType<typeof useRolePermissionMatrixSave>["visibleResources"];
  draft: ReturnType<typeof useRolePermissionMatrixDraft>["draft"];
  saved: ReturnType<typeof useRolePermissionMatrixRoles>["saved"];
  mutation: ReturnType<typeof useRolePermissionMatrixSave>["mutation"];
  setCell: ReturnType<typeof useRolePermissionMatrixCellEditing>["setCell"];
  role: string;
}) {
  return (
    <div
      className="max-w-full overflow-auto rounded-lg border"
      role="region"
      aria-label="Role permissions matrix"
      tabIndex={0}
    >
      <table className="w-full min-w-[900px] border-collapse text-xs">
        <thead className="sticky top-0 z-10 bg-muted">
          <tr>
            <th scope="col" className="sticky start-0 z-20 bg-muted p-3 text-start">
              Resource
            </th>
            {matrixActions.map((action) => (
              <th scope="col" key={action} className="p-2 text-start">
                {describeAction(action)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {visibleResources.map((resource) => (
            <tr key={resource} className="border-t hover:bg-muted/30">
              <th scope="row" className="sticky start-0 bg-background p-3 text-start font-medium">
                {readableResource(resource)}
                <div className="text-[10px] font-normal text-muted-foreground">{resource}</div>
              </th>
              {matrixActions.map((action) => {
                const key = ruleKey(resource, action);
                const decision = draft.get(key) ?? "inherit";
                const changed = decision !== (saved.get(key) ?? "inherit");
                return (
                  <td key={action} className={changed ? "bg-primary/10 p-1" : "p-1"}>
                    <select
                      aria-label={`${resource} ${action} decision`}
                      className="w-full min-w-[69px] rounded-md border bg-background px-1 py-2 text-foreground"
                      value={decision}
                      disabled={mutation.isPending}
                      onChange={(event) => setCell(resource, action, event.target.value as AccessDecision)}
                    >
                      {(["inherit", "allow", "deny"] as const).map((value) => (
                        <option
                          key={value}
                          value={value}
                          disabled={!canStageRoleDecision(role, resource, action, value)}
                        >
                          {value === "inherit" ? "Inherit" : value === "allow" ? "Allow" : "Deny"}
                        </option>
                      ))}
                    </select>
                  </td>
                );
              })}
            </tr>
          ))}
          {visibleResources.length === 0 && (
            <tr>
              <td colSpan={matrixActions.length + 1} className="p-6 text-center">
                No matching resources
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

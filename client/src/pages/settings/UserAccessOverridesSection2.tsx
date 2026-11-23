// Extracted from ./UserAccessOverrides.tsx
import { matrixActions, canStageRoleDecision, ruleKey, readableResource } from "./rolePermissionMatrixModel";
import type { AccessControlAction, AccessControlResource, AccessDecision } from "@shared/accessControlV2";
import { formatAction } from "./UserAccessOverridesSection1";
import type { useUserAccessOverridesPart4 } from "./useUserAccessOverridesPart4";
import type { useUserAccessOverridesPart1 } from "./useUserAccessOverridesPart1";
import type { useUserAccessOverridesPart3 } from "./useUserAccessOverridesPart3";
import type { UseMutationResult } from "@tanstack/react-query";
import type { RoleChange } from "@/pages/settings/rolePermissionMatrixModel";

export function UserAccessOverridesSection2({
  rows,
  draft,
  saved,
  locked,
  batch,
  setDecision,
  currentMember,
}: {
  rows: ReturnType<typeof useUserAccessOverridesPart4>["rows"];
  draft: ReturnType<typeof useUserAccessOverridesPart1>["draft"];
  saved: ReturnType<typeof useUserAccessOverridesPart3>["saved"];
  locked: boolean;
  batch: UseMutationResult<
    { revision: number; applied: number },
    Error,
    { expectedRevision: number; changes: RoleChange[]; reason: string },
    unknown
  >;
  setDecision: (resource: AccessControlResource, action: AccessControlAction, decision: AccessDecision) => void;
  currentMember: ReturnType<typeof useUserAccessOverridesPart4>["currentMember"];
}) {
  return (
    <div
      role="region"
      aria-label="Individual user overrides"
      tabIndex={0}
      className="max-w-full overflow-x-auto rounded-md border"
    >
      <table className="w-full min-w-[920px] text-xs">
        <thead className="bg-muted">
          <tr>
            <th scope="col" className="sticky left-0 bg-muted p-2 text-left">
              Resource
            </th>
            {matrixActions.map((action) => (
              <th key={action} scope="col" className="p-2 text-left">
                {formatAction(action)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((resource) => (
            <tr key={resource} className="border-t">
              <th scope="row" className="sticky left-0 bg-background p-2 text-left">
                {readableResource(resource)}
                <span className="block font-normal text-muted-foreground">{resource}</span>
              </th>
              {matrixActions.map((action) => {
                const key = ruleKey(resource, action);
                const decision = draft.get(key) ?? "inherit";
                return (
                  <td key={action} className={decision !== (saved.get(key) ?? "inherit") ? "bg-primary/10 p-1" : "p-1"}>
                    <select
                      aria-label={`${resource} ${action} user decision`}
                      value={decision}
                      disabled={locked || batch.isPending}
                      className="w-full min-w-[67px] rounded border bg-background p-1.5"
                      onChange={(event) => setDecision(resource, action, event.target.value as AccessDecision)}
                    >
                      {(["inherit", "allow", "deny"] as const).map((value) => (
                        <option
                          key={value}
                          value={value}
                          disabled={!canStageRoleDecision(currentMember?.role ?? "", resource, action, value)}
                        >
                          {value}
                        </option>
                      ))}
                    </select>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

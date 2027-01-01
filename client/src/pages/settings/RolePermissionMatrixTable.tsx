import { canStageRoleDecision, decisions, matrixActions, readableResource, ruleKey } from "./rolePermissionMatrixModel";
import type { AccessControlAction, AccessControlResource, AccessDecision } from "@shared/accessControlV2";
import { describeAction } from "./RolePermissionMatrixFilters";
import { ErpNativeSelect } from "@/erp-core/ErpNativeSelect";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { EmptyState } from "@/components/ui/page-state";
import type { useRolePermissionMatrixSave } from "./useRolePermissionMatrixSave";
import type { useRolePermissionMatrixDraft } from "./useRolePermissionMatrixDraft";
import type { useRolePermissionMatrixRoles } from "./useRolePermissionMatrixRoles";
import type { useRolePermissionMatrixCellEditing } from "./useRolePermissionMatrixCellEditing";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsUsersCatalog } from "@/i18n/catalog/settings-users";

type MatrixProps = {
  visibleResources: ReturnType<typeof useRolePermissionMatrixSave>["visibleResources"];
  draft: ReturnType<typeof useRolePermissionMatrixDraft>["draft"];
  saved: ReturnType<typeof useRolePermissionMatrixRoles>["saved"];
  mutation: Pick<ReturnType<typeof useRolePermissionMatrixSave>["mutation"], "isPending">;
  setCell: ReturnType<typeof useRolePermissionMatrixCellEditing>["setCell"];
  role: string;
};

type DecisionProps = Pick<MatrixProps, "draft" | "saved" | "mutation" | "setCell" | "role">;

function DecisionSelect({
  resource,
  action,
  draft,
  saved,
  mutation,
  setCell,
  role,
}: DecisionProps & { resource: AccessControlResource; action: AccessControlAction }) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  const key = ruleKey(resource, action);
  const decision = draft.get(key) ?? "inherit";
  const changed = decision !== (saved.get(key) ?? "inherit");
  return (
    <div className="min-w-0 space-y-1">
      <ErpNativeSelect
        aria-label={t("settings-users.decision", { resource: String(resource), action: String(action) })}
        className={
          "h-11 w-full min-w-0 text-base sm:text-sm " +
          (changed ? "border-primary bg-primary/10 " : "") +
          (decision === "allow"
            ? "text-success-soft-foreground"
            : decision === "deny"
              ? "text-destructive-soft-foreground"
              : "")
        }
        value={decision}
        disabled={mutation.isPending}
        onChange={(event) => setCell(resource, action, event.target.value as AccessDecision)}
      >
        {decisions.map((value) => (
          <option key={value} value={value} disabled={!canStageRoleDecision(role, resource, action, value)}>
            {describeAction(value)}
          </option>
        ))}
      </ErpNativeSelect>
      {changed && <span className="block text-xs font-medium text-primary">{t("settings-users.unsaved")}</span>}
    </div>
  );
}

function ResourceTitle({ resource }: { resource: AccessControlResource }) {
  return (
    <span className="block min-w-0 space-y-1">
      <span className="block break-words font-semibold">{readableResource(resource)}</span>
      <span className="block [overflow-wrap:anywhere] text-xs font-normal text-muted-foreground">{resource}</span>
    </span>
  );
}

function ResourceCards({ visibleResources, ...props }: MatrixProps) {
  const { t, tNode } = useModuleTranslation(settingsUsersCatalog);
  return (
    <div className="min-w-0 space-y-2" role="region" aria-label={t("settings-users.rolePermissionsMatrix")}>
      {visibleResources.map((resource) => {
        const changedCount = matrixActions.filter((action) => {
          const key = ruleKey(resource, action);
          return (props.draft.get(key) ?? "inherit") !== (props.saved.get(key) ?? "inherit");
        }).length;
        return (
          <details key={resource} className="min-w-0 rounded-xl border bg-card shadow-sm">
            <summary className="min-h-11 cursor-pointer rounded-xl p-3 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring">
              <span className="inline-flex max-w-[85%] flex-col align-middle">
                <ResourceTitle resource={resource} />
                {changedCount > 0 && (
                  <span className="mt-1 text-xs font-medium text-primary">
                    {tNode("settings-users.unsavedChanges", { changedCount })}
                  </span>
                )}
              </span>
            </summary>
            <div className="grid min-w-0 grid-cols-1 gap-3 border-t p-3 min-[380px]:grid-cols-2">
              {matrixActions.map((action) => (
                <div key={action} className="min-w-0 space-y-1.5">
                  <span className="block break-words text-sm font-medium">{describeAction(action)}</span>
                  <DecisionSelect {...props} resource={resource} action={action} />
                </div>
              ))}
            </div>
          </details>
        );
      })}
    </div>
  );
}

export function RolePermissionMatrixTable({ visibleResources, ...props }: MatrixProps) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  const isPhone = useErpPhoneLayout();
  if (!visibleResources.length) return <EmptyState title={t("settings-users.noMatchingResources")} />;
  if (isPhone) return <ResourceCards visibleResources={visibleResources} {...props} />;

  return (
    <DataTable
      mobileLayout="scroll"
      maxHeight="70vh"
      stickyFirstColumn
      className="min-w-max"
      wrapperClassName="rounded-xl"
      scrollLabel={t("settings-users.rolePermissionsMatrix")}
      columns={[
        {
          id: "resource",
          header: t("settings-users.resource"),
          headerClassName: "min-w-[12rem] p-3 sm:px-3",
          className: "p-3 text-start",
          rowHeader: true,
          cell: (resource) => <ResourceTitle resource={resource} />,
        },
        ...matrixActions.map((action): DataTableColumn<AccessControlResource> => ({
          id: action,
          header: describeAction(action),
          headerClassName: "min-w-[7rem] p-3 sm:px-3 font-medium",
          className: "p-2 align-top",
          cell: (resource) => <DecisionSelect {...props} resource={resource} action={action} />,
        })),
      ]}
      rows={visibleResources}
      rowKey={(resource) => resource}
    />
  );
}

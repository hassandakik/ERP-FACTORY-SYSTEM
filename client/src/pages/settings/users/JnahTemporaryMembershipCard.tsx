import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { COMPANY_ROLE_PATHS } from "@/lib/api/companyRolePaths";
import { API } from "@/lib/api/endpoints";
import { useSaveAction } from "@/hooks/use-save-action";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { AuthMe } from "@shared/apiTypes";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsUsersCatalog } from "@/i18n/catalog/settings-users";
import {
  JNAH_CORRECTION_COMPANIES,
  type OwnRole,
  type TemporaryMembershipMarkers,
  isRecordedTemporaryRole,
  canRestoreOriginalMemberships,
  readTemporaryMemberships,
} from "./jnahTemporaryMembershipStore";
import {
  changeTemporaryMembership,
  loadOwnCorrectionRoles,
  type TemporaryMembershipAction,
} from "./jnahTemporaryMembershipApi";

type Company = (typeof JNAH_CORRECTION_COMPANIES)[number];
function MembershipRow({
  company,
  role,
  markers,
  busy,
  onAction,
}: {
  company: Company;
  role?: OwnRole;
  markers: TemporaryMembershipMarkers | null;
  busy: boolean;
  onAction: (action: TemporaryMembershipAction) => void;
}) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  const removable = !!role && isRecordedTemporaryRole(role, markers);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3">
      <div>
        <p className="font-medium">
          {company.name} (#{company.id})
        </p>
        <p className="text-sm text-muted-foreground">
          {role
            ? t(removable ? "settings-users.jnahTemporaryCreated" : "settings-users.jnahTemporaryExisting", {
                id: String(role.id),
                role: role.role,
              })
            : t("settings-users.jnahTemporaryMissing")}
        </p>
      </div>
      {!role && (
        <Button size="sm" disabled={busy || !markers} onClick={() => onAction({ companyId: company.id, kind: "add" })}>
          {t("settings-users.jnahTemporaryAdd")}
        </Button>
      )}
      {removable && (
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => onAction({ companyId: company.id, kind: "remove" })}
        >
          {t("settings-users.jnahTemporaryRemove")}
        </Button>
      )}
    </div>
  );
}
function MembershipConfirmation({
  action,
  onCancel,
  onConfirm,
  busy,
}: {
  action: TemporaryMembershipAction | null;
  onCancel: () => void;
  onConfirm: () => void;
  busy: boolean;
}) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  const company = JNAH_CORRECTION_COMPANIES.find((row) => row.id === action?.companyId);
  return (
    <AlertDialog
      open={!!action}
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t(action?.kind === "remove" ? "settings-users.jnahTemporaryRemove" : "settings-users.jnahTemporaryAdd")}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t(
              action?.kind === "remove"
                ? "settings-users.jnahTemporaryConfirmRemove"
                : "settings-users.jnahTemporaryConfirmAdd",
              { company: company?.name ?? "" }
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{t("settings-users.cancel")}</AlertDialogCancel>
          <AlertDialogAction disabled={busy} onClick={onConfirm}>
            {t("settings-users.jnahTemporaryConfirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
function VerifiedMemberships({ actorId, activeCompanyId }: { actorId: string; activeCompanyId: number }) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  const [action, setAction] = useState<TemporaryMembershipAction | null>(null);
  const rolesKey = [COMPANY_ROLE_PATHS.ownJnahCorrection, actorId, "jnah-temporary", activeCompanyId] as const;
  const roles = useQuery({
    queryKey: rolesKey,
    queryFn: () => loadOwnCorrectionRoles(actorId),
    retry: false,
    staleTime: 0,
  });
  const save = useSaveAction({
    mutationFn: (pending: TemporaryMembershipAction) => changeTemporaryMembership(actorId, activeCompanyId, pending),
    invalidate: [rolesKey],
    waitForRefresh: true,
    success: t("settings-users.jnahTemporarySaved"),
    errorTitle: t("settings-users.saveFailed"),
    onSaved: () => setAction(null),
  });
  const markers = readTemporaryMemberships(actorId);
  if (roles.isError)
    return (
      <div className="space-y-2" role="status">
        <p>{t("settings-users.jnahTemporarySwitchCompany")}</p>
        <Button variant="outline" size="sm" onClick={() => void roles.refetch()}>
          {t("settings-users.tryAgain")}
        </Button>
      </div>
    );
  if (!roles.data || roles.isFetching) return <p role="status">{t("settings-users.jnahTemporaryLoading")}</p>;
  const restorable = canRestoreOriginalMemberships(roles.data, markers);
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {t("settings-users.jnahTemporaryOriginals", {
          ids:
            roles.data
              .filter((role) => !isRecordedTemporaryRole(role, markers))
              .map((role) => `#${role.id} (${role.companyId}, ${role.role})`)
              .join(", ") || "—",
        })}
      </p>
      {!restorable && <p role="alert">{t("settings-users.jnahTemporaryRestoreBlocked")}</p>}
      {!markers && <p role="alert">{t("settings-users.jnahTemporaryStorageUnavailable")}</p>}
      {restorable &&
        JNAH_CORRECTION_COMPANIES.map((company) => (
          <MembershipRow
            key={company.id}
            company={company}
            role={roles.data.find((role) => role.companyId === company.id)}
            markers={markers}
            busy={save.isPending}
            onAction={setAction}
          />
        ))}
      <MembershipConfirmation
        action={action}
        busy={save.isPending}
        onCancel={() => setAction(null)}
        onConfirm={() => action && save.mutate(action)}
      />
    </div>
  );
}
/** A self-only panel, independent of the protected user directory. */
export function JnahTemporaryMembershipCard() {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  const { selectedCompany } = useCompany();
  const { data: actor } = useQuery<AuthMe>({ queryKey: [API.auth.me.path] });
  if (
    !actor ||
    actor.username !== "dev" ||
    !selectedCompany ||
    !hasRolePermission(actor.currentRole ?? actor.role, "system.developer")
  )
    return null;
  return (
    <Card data-testid="jnah-temporary-memberships">
      <CardHeader>
        <CardTitle>{t("settings-users.jnahTemporaryTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">{t("settings-users.jnahTemporaryExplanation")}</p>
        <VerifiedMemberships
          key={`${actor.id}:${selectedCompany.id}`}
          actorId={String(actor.id)}
          activeCompanyId={selectedCompany.id}
        />
      </CardContent>
    </Card>
  );
}

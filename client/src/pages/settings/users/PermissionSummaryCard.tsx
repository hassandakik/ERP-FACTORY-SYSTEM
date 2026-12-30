import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { CheckCircle2, AlertTriangle, ShieldOff, ShieldCheck } from "lucide-react";
import { posCustomerAccessText } from "@shared/posCustomerAccess";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsUsersCatalog, settingsUsersText } from "@/i18n/catalog/settings-users";

interface PermissionEntry {
  label: string;
  dangerous: boolean;
}

function getPermissions(
  role: string,
  flags: {
    canDeleteRecords?: boolean;
    canSellNegativeStock?: boolean;
    canAccessCustomers?: boolean;
    daybookEditDays?: number;
  }
): PermissionEntry[] {
  const perms = rolePermissions(role, flags.canDeleteRecords);
  // A View Only role cannot mutate, irrespective of stale editable-role flags.
  if (hasRolePermission(role, "restricted.view_only") || hasRolePermission(role, "restricted.create_only"))
    return perms;

  if (flags.canSellNegativeStock) {
    perms.push({ label: settingsUsersText("settings-users.sellItemsEvenWhen"), dangerous: true });
  }

  if (flags.canAccessCustomers) {
    perms.push({ label: posCustomerAccessText.summary, dangerous: false });
  }

  if ((flags.daybookEditDays ?? 0) > 0) {
    perms.push({
      label: settingsUsersText("settings-users.backDateEntriesUp", {
        count: Number(flags.daybookEditDays),
        daybookEditDays: String(flags.daybookEditDays),
      }),
      dangerous: (flags.daybookEditDays ?? 0) > 7,
    });
  }

  return perms;
}

function rolePermissions(role: string, canDeleteRecords?: boolean): PermissionEntry[] {
  const perms: PermissionEntry[] = [];

  switch (role) {
    case "Admin":
    case "Developer":
      perms.push({ label: settingsUsersText("settings-users.manageAllUsersAnd"), dangerous: false });
      perms.push({ label: settingsUsersText("settings-users.deleteAndVoidAny"), dangerous: true });
      perms.push({ label: settingsUsersText("settings-users.exportAllCompanyData"), dangerous: true });
      perms.push({ label: settingsUsersText("settings-users.accessAllFinancialReports"), dangerous: false });
      perms.push({ label: settingsUsersText("settings-users.changePricesAndExchange"), dangerous: true });
      break;

    case "Owner":
      perms.push({ label: settingsUsersText("settings-users.accessAllFinancialReports"), dangerous: false });
      perms.push({ label: settingsUsersText("settings-users.viewAndEditAny"), dangerous: false });
      break;

    case "Manager":
      perms.push({ label: settingsUsersText("settings-users.createAndEditVouchers"), dangerous: false });
      if (canDeleteRecords) {
        perms.push({ label: settingsUsersText("settings-users.deleteAndVoidRecords"), dangerous: true });
      }
      break;

    case "ERP Tester":
      perms.push({ label: settingsUsersText("settings-users.managerLevelOperationalAccess"), dangerous: false });
      perms.push({ label: settingsUsersText("settings-users.noSystemSettingsOr"), dangerous: false });
      if (canDeleteRecords)
        perms.push({ label: settingsUsersText("settings-users.deleteAssignedCompanyRecords"), dangerous: true });
      break;

    case "View Only":
      perms.push({ label: settingsUsersText("settings-users.browseErpAndFactory"), dangerous: false });
      perms.push({ label: settingsUsersText("settings-users.cannotCreateEditImport"), dangerous: false });
      break;

    case "Create Only":
      perms.push({ label: settingsUsersText("settings-users.browseErpAndFactory"), dangerous: false });
      perms.push({ label: settingsUsersText("settings-users.addApprovedNewRecords"), dangerous: false });
      perms.push({ label: settingsUsersText("settings-users.cannotEditDeleteApprove"), dangerous: false });
      break;

    case "Normal User":
      perms.push({ label: settingsUsersText("settings-users.onlyExplicitlyGrantedPage"), dangerous: false });
      break;

    case "POS":
      perms.push({ label: settingsUsersText("settings-users.pointOfSaleTransactions"), dangerous: false });
      break;
  }
  return perms;
}

function getDangerWarnings(
  role: string,
  flags: {
    canDeleteRecords?: boolean;
    canSellNegativeStock?: boolean;
    daybookEditDays?: number;
  }
): string[] {
  const warns: string[] = [];
  if (hasRolePermission(role, "restricted.view_only") || hasRolePermission(role, "restricted.create_only"))
    return warns;

  if (hasRolePermission(role, "system.admin")) {
    warns.push(settingsUsersText("settings-users.warnUnrestricted"));
  }

  if (flags.canDeleteRecords && !hasRolePermission(role, "system.admin")) {
    warns.push(settingsUsersText("settings-users.warnDelete"));
  }

  if (flags.canSellNegativeStock) {
    warns.push(settingsUsersText("settings-users.warnNegativeStock"));
  }

  if ((flags.daybookEditDays ?? 0) > 30) {
    warns.push(settingsUsersText("settings-users.warnBackdate"));
  }

  return warns;
}

interface Props {
  role: string;
  canDeleteRecords?: boolean;
  canSellNegativeStock?: boolean;
  canAccessCustomers?: boolean;
  daybookEditDays?: number;
}

export function PermissionSummaryCard({
  role,
  canDeleteRecords,
  canSellNegativeStock,
  canAccessCustomers,
  daybookEditDays,
}: Props) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  const flags = { canDeleteRecords, canSellNegativeStock, canAccessCustomers, daybookEditDays };
  const perms = getPermissions(role, flags);
  const warnings = getDangerWarnings(role, flags);
  const dangerCount = perms.filter((p) => p.dangerous).length;

  if (perms.length === 0) return null;

  return (
    <div className="min-w-0 space-y-3 rounded-xl border bg-muted/20 p-3" data-testid="permission-summary-card">
      <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
        {dangerCount > 0 ? (
          <ShieldCheck className="h-3.5 w-3.5 text-warning-soft-foreground" />
        ) : (
          <ShieldCheck className="h-3.5 w-3.5 text-muted-foreground" />
        )}
        {t("settings-users.permissionPreview")}
      </div>

      <ul className="space-y-2">
        {perms.map((p, i) => (
          <li key={i} className="flex items-start gap-2 text-sm">
            {p.dangerous ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 text-warning-soft-foreground shrink-0" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 text-success-soft-foreground shrink-0" />
            )}
            <span className={p.dangerous ? "text-warning-soft-foreground" : ""}>{p.label}</span>
          </li>
        ))}
      </ul>

      {warnings.length > 0 && (
        <div className="space-y-2 rounded-lg border border-warning-soft-border bg-warning-soft p-3">
          {warnings.map((w, i) => (
            <p key={i} className="flex items-start gap-1.5 text-sm text-warning-soft-foreground">
              <ShieldOff className="mt-0.5 h-4 w-4 shrink-0" />
              {w}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/page-state";
import { Users, ChevronRight, Shield } from "lucide-react";
import { FACTORY_SETTINGS_PAGES } from "@/app/factoryAccessRegistry";
import { FEATURE_KEYS } from "@shared/schema";
import type { SettingsUserRow } from "../settingsTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsUsersCatalog, settingsUsersText } from "@/i18n/catalog/settings-users";

const FACTORY_PAGE_COUNT = FACTORY_SETTINGS_PAGES.length;
const ERP_PAGE_COUNT = FEATURE_KEYS.length;

function getRoleBadgeClass(role: string): string {
  switch (role?.toLowerCase()) {
    case "developer":
      return "border-border bg-muted text-foreground";
    case "admin":
      return "border-blue-300 bg-blue-100 text-blue-700 dark:border-blue-700 dark:bg-blue-950 dark:text-blue-300";
    case "owner":
      return "border-violet-300 bg-violet-100 text-violet-700 dark:border-violet-700 dark:bg-violet-950 dark:text-violet-300";
    case "manager":
      return "border-warning-soft-border bg-warning-soft text-warning-soft-foreground";
    case "pos":
      return "border-success-soft-border bg-success-soft text-success-soft-foreground";
    case "erp tester":
      return "border-cyan-300 bg-cyan-100 text-cyan-700 dark:border-cyan-700 dark:bg-cyan-950 dark:text-cyan-300";
    case "view only":
      return "border-sky-300 bg-sky-100 text-sky-700 dark:border-sky-700 dark:bg-sky-950 dark:text-sky-300";
    default:
      return "border-border bg-muted text-muted-foreground";
  }
}

function isPrivilegedUser(user: SettingsUserRow): boolean {
  return ["admin", "owner", "developer"].includes(user.role?.toLowerCase() ?? "");
}

function accessSummary(user: SettingsUserRow): { label: string; variant: "default" | "secondary" | "outline" } {
  const privileged = isPrivilegedUser(user);
  const hasERP = privileged || (user.hasErpAccess ?? true);
  const hasFactory = privileged || (user.hasFactoryAccess ?? true);
  if (!user.pageAccess) return { label: settingsUsersText("settings-users.notInThisCompany"), variant: "outline" };
  if (hasERP && hasFactory) return { label: settingsUsersText("settings-users.erpFactory"), variant: "default" };
  if (hasERP) return { label: settingsUsersText("settings-users.erpOnly"), variant: "secondary" };
  if (hasFactory) return { label: settingsUsersText("settings-users.factoryOnly"), variant: "secondary" };
  return { label: settingsUsersText("settings-users.noAccess"), variant: "outline" };
}

function pagesSummary(user: SettingsUserRow): string {
  const privileged = isPrivilegedUser(user);
  if (!user.pageAccess) return settingsUsersText("settings-users.noAccess");
  if (privileged || user.pageAccess.length === 0) return settingsUsersText("settings-users.fullAccess");
  const factoryKeys = new Set(FACTORY_SETTINGS_PAGES.map((p) => p.key));
  const erpKeys = new Set<string>(FEATURE_KEYS);
  const fCount = user.pageAccess.filter((k: string) => factoryKeys.has(k)).length;
  const eCount = user.pageAccess.filter((k: string) => erpKeys.has(k)).length;
  const parts: string[] = [];
  if (fCount > 0)
    parts.push(settingsUsersText("settings-users.factoryPages", { count: fCount, total: FACTORY_PAGE_COUNT }));
  if (eCount > 0) parts.push(settingsUsersText("settings-users.erpPages", { count: eCount, total: ERP_PAGE_COUNT }));
  return parts.length > 0
    ? settingsUsersText("settings-users.custom2", { parts: String(parts.join(" · ")) })
    : settingsUsersText("settings-users.fullAccess");
}

interface UserListTableProps {
  users: SettingsUserRow[];
  isLoading: boolean;
  selectedUserId?: string | null;
  onSelectUser: (user: SettingsUserRow) => void;
}

export function UserListTable({ users, isLoading, selectedUserId, onSelectUser }: UserListTableProps) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  if (isLoading) {
    return (
      <div className="space-y-2">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-16 w-full rounded-md" />
        ))}
      </div>
    );
  }

  if (users.length === 0) {
    return (
      <EmptyState
        icon={Users}
        title={t("settings-users.noUsersYet")}
        description={t("settings-users.clickAddUserTo")}
        className="py-12"
      />
    );
  }

  return (
    <div className="space-y-1.5">
      {users.map((user) => {
        const privileged = isPrivilegedUser(user);
        const access = accessSummary(user);
        const pages = pagesSummary(user);
        const isSelected = selectedUserId === user.id;
        return (
          <button
            key={user.id}
            type="button"
            className={`w-full text-start rounded-md border px-4 py-3 flex items-center gap-4 transition-colors hover-elevate ${
              isSelected ? "border-primary bg-accent" : "bg-card"
            }`}
            onClick={() => onSelectUser(user)}
            data-testid={`row-user-${user.id}`}
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted font-semibold text-sm text-muted-foreground uppercase">
              {(user.displayName || user.username).charAt(0)}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-medium text-sm">{user.displayName || user.username}</span>
                {user.displayName && <span className="text-xs text-muted-foreground font-mono">{user.username}</span>}
                {user.role && (
                  <Badge variant="outline" className={`text-xs capitalize gap-1 ${getRoleBadgeClass(user.role)}`}>
                    {privileged && <Shield className="h-3 w-3" />}
                    {user.role}
                  </Badge>
                )}
              </div>
              <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                <span
                  className={`text-xs ${access.variant === "outline" ? "text-destructive" : "text-muted-foreground"}`}
                >
                  {access.label}
                </span>
                <span className="text-xs text-muted-foreground">·</span>
                <span className="text-xs text-muted-foreground">{pages}</span>
              </div>
            </div>
            <ChevronRight
              className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${isSelected ? "text-primary rotate-90" : ""}`}
            />
          </button>
        );
      })}
    </div>
  );
}

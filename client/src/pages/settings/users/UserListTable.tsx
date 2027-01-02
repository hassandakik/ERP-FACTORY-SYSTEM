import { useState } from "react";
import { searchAny } from "@shared/searchNormalization";
import { BLUE_HEAD_CLASS, SURFACE_CLASS } from "@/components/pageLook";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { SearchField } from "@/components/ui/search-field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { avatarColor, initials } from "@/lib/avatars";
import { cn } from "@/lib/utils";
import { hasRolePermissionIgnoringCase } from "@shared/accessControlV2RolePermissions";
import { userRolePillClass } from "@/lib/statusColors";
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

function isPrivilegedUser(user: SettingsUserRow): boolean {
  return hasRolePermissionIgnoringCase(user.role, "company.privileged");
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
  /** The users active in the app now. */
  onlineIds: ReadonlySet<string>;
}

const ALL_ROLES = "__all__";

export function UserListTable({ users, isLoading, selectedUserId, onSelectUser, onlineIds }: UserListTableProps) {
  const [search, setSearch] = useState("");
  const [role, setRole] = useState(ALL_ROLES);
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

  const shown = users.filter(
    (user) =>
      (role === ALL_ROLES || user.role === role) && searchAny(search, user.displayName, user.username, user.role)
  );
  return (
    <section className={cn(SURFACE_CLASS, BLUE_HEAD_CLASS)} aria-label={t("settings-users.usersCount")}>
      <div className="flex flex-wrap items-center gap-3 p-4">
        <SearchField
          value={search}
          onValueChange={setSearch}
          placeholder={t("settings-users.searchUsers")}
          wrapperClassName="min-w-[12rem] flex-1"
          data-testid="input-user-search"
        />
        <Select value={role} onValueChange={setRole}>
          <SelectTrigger className="w-44" aria-label={t("settings-users.roleColumn")} data-testid="select-user-role">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_ROLES}>{t("settings-users.allRoles")}</SelectItem>
            {rolesOf(users).map((name) => (
              <SelectItem key={name} value={name} className="capitalize">
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <DataTable
        columns={userColumns(onlineIds)}
        rows={shown}
        rowKey={(user) => user.id}
        rowProps={(user) => ({
          "data-testid": `row-user-${user.id}`,
          "aria-label": settingsUsersText("settings-users.openUser", { name: user.displayName || user.username }),
          className: cn("cursor-pointer hover-elevate", selectedUserId === user.id && "bg-primary/10"),
        })}
        onRowClick={onSelectUser}
        emptyMessage={t("settings-users.noUserMatches")}
      />
    </section>
  );
}

/** The roles these users hold, each once. */
export function rolesOf(users: readonly SettingsUserRow[]): string[] {
  return [...new Set(users.flatMap((user) => (user.role ? [user.role] : [])))].sort((a, b) => a.localeCompare(b));
}

function userColumns(onlineIds: ReadonlySet<string>): DataTableColumn<SettingsUserRow>[] {
  return [
    {
      id: "user",
      header: settingsUsersText("settings-users.userColumn"),
      phone: "title",
      cell: (user) => <UserName user={user} />,
    },
    {
      id: "role",
      header: settingsUsersText("settings-users.roleColumn"),
      cell: (user) =>
        user.role && (
          <Badge variant="outline" className={`gap-1 text-xs capitalize ${userRolePillClass(user.role)}`}>
            {isPrivilegedUser(user) && <Shield className="h-3 w-3" />}
            {user.role}
          </Badge>
        ),
    },
    {
      id: "access",
      header: settingsUsersText("settings-users.accessColumn"),
      cell: (user) => {
        const access = accessSummary(user);
        return (
          <div className="text-sm">
            <span className={access.variant === "outline" ? "text-destructive" : undefined}>{access.label}</span>
            <span className="block text-xs text-muted-foreground">{pagesSummary(user)}</span>
          </div>
        );
      },
    },
    {
      id: "status",
      header: settingsUsersText("settings-users.statusColumn"),
      cell: (user) =>
        onlineIds.has(user.id) ? <Badge variant="success">{settingsUsersText("settings-users.online")}</Badge> : "—",
    },
    {
      id: "open",
      header: "",
      label: settingsUsersText("settings-users.userColumn"),
      headerClassName: "w-10",
      phone: "hidden",
      cell: () => <ChevronRight className="h-4 w-4 text-muted-foreground rtl:-scale-x-100" aria-hidden="true" />,
    },
  ];
}

function UserName({ user }: { user: SettingsUserRow }) {
  const name = user.displayName || user.username;
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span
        className={cn("grid size-9 shrink-0 place-items-center rounded-full text-xs font-semibold", avatarColor(name))}
      >
        {initials(name)}
      </span>
      <span className="min-w-0">
        <span className="block truncate font-semibold">{name}</span>
        {user.displayName && <span className="block text-xs text-muted-foreground">{user.username}</span>}
      </span>
    </div>
  );
}

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Layers, User } from "lucide-react";
import { StatCard } from "@/components/StatCard";
import { settingsUsersCatalog } from "@/i18n/catalog/settings-users";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { visibleTabInterval } from "@/lib/queryPolicies";
import type { SettingsUserRow } from "../settingsTypes";
import { rolesOf } from "./UserListTable";

/** The users active in the app now, refreshed while the page is open. */
export function useOnlineUserIds(): ReadonlySet<string> {
  const { data } = useQuery<{ userId: string | null }[]>({
    queryKey: ["/api/user-presence"],
    refetchInterval: visibleTabInterval(30_000),
  });
  return useMemo(
    () => new Set((Array.isArray(data) ? data : []).flatMap((row) => (row.userId ? [String(row.userId)] : []))),
    [data]
  );
}

export function UserFigures({
  users,
  onlineIds,
}: {
  users: readonly SettingsUserRow[];
  onlineIds: ReadonlySet<string>;
}) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-3" data-testid="user-figures">
      <StatCard filled icon={User} title={t("settings-users.usersCount")} value={users.length} />
      <StatCard
        filled
        tone="success"
        icon={Check}
        title={t("settings-users.onlineNow")}
        value={users.filter((user) => onlineIds.has(user.id)).length}
      />
      <StatCard
        filled
        tone="chart-4"
        icon={Layers}
        title={t("settings-users.typesInUse")}
        value={rolesOf(users).length}
      />
    </div>
  );
}

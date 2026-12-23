import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { API } from "@/lib/api/endpoints";
import { queryClient } from "@/lib/queryClient";
import type { SettingsUserRow } from "../settingsTypes";

const ALL_USERS = API.user.logins.path;
const COMPANY_USERS = API.user.companyUsers.path;

/** Reload both user lists after a user is added, changed or removed. */
export function refreshSettingsUsers() {
  for (const path of [ALL_USERS, COMPANY_USERS]) void queryClient.invalidateQueries({ queryKey: [path] });
}

/**
 * The users this screen manages. ERP lists every login, but that list holds only the login itself:
 * role, app access, pages and hidden fields come from the company's list. Both must load before a user
 * can be edited, because the editor saves the whole access profile.
 */
export function useSettingsUsers(appMode: string | undefined) {
  const erp = appMode !== "factory";
  const logins = useQuery<SettingsUserRow[]>({ queryKey: [ALL_USERS], enabled: erp });
  const members = useQuery<SettingsUserRow[]>({ queryKey: [COMPANY_USERS] });
  const users = useMemo(() => {
    if (!members.data || (erp && !logins.data)) return [];
    const access = new Map(members.data.map((user) => [user.id, user]));
    const rows = erp ? (logins.data ?? []).map((user) => ({ ...user, ...access.get(user.id) })) : [...members.data];
    return rows.sort((a, b) => (a.displayName || a.username || "").localeCompare(b.displayName || b.username || ""));
  }, [erp, logins.data, members.data]);
  const failed = (erp && logins.isError && !logins.data) || (members.isError && !members.data);
  return {
    users,
    failed,
    isLoading: !failed && ((erp && logins.isLoading) || members.isLoading),
    refetch: () => void Promise.all([erp && logins.refetch(), members.refetch()]),
  };
}

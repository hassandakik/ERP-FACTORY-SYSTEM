import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { DataTableColumn } from "@/components/ui/data-table";
import { visibleTabInterval } from "@/lib/queryPolicies";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Button } from "@/components/ui/button";

import { DataTable } from "@/components/ui/data-table";

import { Badge } from "@/components/ui/badge";

import { useQuery } from "@tanstack/react-query";
import { Building2, Eye } from "lucide-react";
import { userPresence } from "@shared/schema";

import { getPageLabel } from "./pageLabels";
import { RemoteSupportWatchDialog } from "./RemoteSupportWatchDialog";
import type { AuthMe } from "@shared/apiTypes";
import { API } from "@/lib/api/endpoints";
import { SectionHeading } from "@/components/ui/section-heading";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import {
  settingsSessionsCatalog,
  SettingsSessionsMessage,
  settingsSessionsText,
} from "@/i18n/catalog/settings-sessions";

type ActiveUsersRow = {
  id: number;
  role: string | null;
  companyId: number | null;
  sessionId: string;
  username: string;
  companyName: string | null;
  userId: string;
  currentRoute: string;
  lastSeen: Date;
};

const USER_TO_CURRENT_PAGE_COLUMNS: DataTableColumn<ActiveUsersRow>[] = [
  {
    id: "user",
    get header() {
      return settingsSessionsText("settings-sessions.user");
    },
    className: "font-medium",
    cell: (presence) => presence.username,
  },
  {
    id: "role",
    get header() {
      return settingsSessionsText("settings-sessions.role");
    },
    cell: (presence) => <Badge variant="outline">{presence.role || "—"}</Badge>,
  },
  {
    id: "currentPage",
    get header() {
      return settingsSessionsText("settings-sessions.currentPage");
    },
    className: "text-muted-foreground",
    cell: (presence) => getPageLabel(presence.currentRoute),
  },
];

function activeUsersSectionColumns({
  formatTimeAgo,
  canWatchUsers,
  setWatchingUser,
}: {
  formatTimeAgo: (dateStr: string | Date) => string;
  canWatchUsers: boolean;
  setWatchingUser: Dispatch<SetStateAction<{ userId: string; username: string } | null>>;
}): (DataTableColumn<ActiveUsersRow> | false)[] {
  return [
    ...USER_TO_CURRENT_PAGE_COLUMNS,
    {
      id: "lastActive",
      header: settingsSessionsText("settings-sessions.lastActive"),
      className: "text-muted-foreground",
      cell: (presence) => formatTimeAgo(presence.lastSeen),
    },
    canWatchUsers && {
      id: "watch",
      header: "",
      label: settingsSessionsText("settings-sessions.watch"),
      headerClassName: "w-16",
      phone: "actions",
      cell: (presence) => (
        <Button
          size="sm"
          variant="ghost"
          data-testid={`button-watch-${presence.userId}`}
          disabled={!presence.userId}
          onClick={() =>
            presence.userId && setWatchingUser({ userId: String(presence.userId), username: presence.username })
          }
        >
          <Eye className="h-3.5 w-3.5 me-1" />
          <SettingsSessionsMessage k="settings-sessions.watch" />
        </Button>
      ),
    },
  ];
}

/** Company of the users below. */
function CompanyNameHeading({
  companyId,
  getCompanyName,
}: {
  companyId: string;
  getCompanyName: (companyId: number | null) => string;
}) {
  const { t } = useModuleTranslation(settingsSessionsCatalog);
  return (
    <h3 className="font-medium">
      {companyId === "unassigned" ? t("settings-sessions.noCompanySelected") : getCompanyName(Number(companyId))}
    </h3>
  );
}

export function ActiveUsersSection() {
  const { t } = useModuleTranslation(settingsSessionsCatalog);
  const [watchingUser, setWatchingUser] = useState<{ userId: string; username: string } | null>(null);

  const { data: currentUser } = useQuery<AuthMe>({ queryKey: [API.auth.me.path] });
  const canWatchUsers = hasRolePermission(currentUser?.role, "company.privileged");

  type PresenceRow = typeof userPresence.$inferSelect;

  const {
    data: presenceData,
    isLoading,
    isError,
    refetch,
  } = useQuery<PresenceRow[]>({
    queryKey: ["/api/user-presence"],
    refetchInterval: visibleTabInterval(30_000),
  });

  const { data: companies } = useQuery<{ id: number; name: string }[]>({
    queryKey: [API.companies.list.path],
  });

  const formatTimeAgo = (dateStr: string | Date) => {
    const date = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);

    if (diffMins < 1) return t("settings-sessions.justNow");
    if (diffMins === 1) return t("settings-sessions.t1MinAgo");
    if (diffMins < 60) return t("settings-sessions.minsAgo", { diffMins: String(diffMins) });
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours === 1) return t("settings-sessions.t1HourAgo");
    return t("settings-sessions.hoursAgo", { diffHours: String(diffHours) });
  };

  const getCompanyName = (companyId: number | null) => {
    if (!companyId || !companies) return "—";
    const company = companies.find((c) => c.id === companyId);
    return company?.name || t("settings-sessions.unknown");
  };

  // Group users by company
  const safePresenceData = Array.isArray(presenceData) ? presenceData : [];
  const groupedUsers = safePresenceData.reduce<Record<string, PresenceRow[]>>((acc, presence) => {
    const companyId = presence.companyId || "unassigned";
    if (!acc[companyId]) {
      acc[companyId] = [];
    }
    acc[companyId].push(presence);
    return acc;
  }, {});

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Eye className="h-5 w-5" />
        <SectionHeading>{t("settings-sessions.activeUsers")}</SectionHeading>
      </div>
      <p className="text-muted-foreground">{t("settings-sessions.monitorCurrentlyActiveUsers")}</p>

      {isLoading ? (
        <LoadingState title={t("settings-sessions.loadingActiveUsers")} className="p-6" />
      ) : isError && !presenceData ? (
        <ErrorState onAction={() => void refetch()} actionLabel={t("settings-sessions.tryAgain")} className="p-6" />
      ) : safePresenceData.length === 0 ? (
        <EmptyState title={t("settings-sessions.noActiveUsersAt")} className="p-6" />
      ) : (
        <div className="space-y-4">
          {Object.entries(groupedUsers).map(([companyId, users]) => (
            <Card key={companyId} className="overflow-hidden">
              <div className="px-4 py-3 bg-muted/50 border-b">
                <div className="flex items-center gap-2">
                  <Building2 className="h-4 w-4" />
                  <CompanyNameHeading companyId={companyId} getCompanyName={getCompanyName} />
                  <Badge variant="secondary" className="ms-2">
                    {users.length}
                  </Badge>
                </div>
              </div>
              {/* Desktop table */}
              <div className="hidden sm:block">
                <DataTable
                  columns={activeUsersSectionColumns({ formatTimeAgo, canWatchUsers, setWatchingUser })}
                  rows={users}
                  rowKey={(presence) => presence.id}
                  rowProps={(presence) => ({ "data-testid": `row-presence-${presence.id}` })}
                />
              </div>
              {/* Mobile card list */}
              <div className="sm:hidden divide-y">
                {users.map((presence) => (
                  <div key={presence.id} data-testid={`row-presence-${presence.id}`} className="p-3 space-y-1">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-medium text-sm">{presence.username}</span>
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="text-xs">
                          {presence.role || "—"}
                        </Badge>
                        {canWatchUsers && (
                          <Button
                            size="sm"
                            variant="ghost"
                            data-testid={`button-watch-mobile-${presence.userId}`}
                            disabled={!presence.userId}
                            onClick={() =>
                              presence.userId &&
                              setWatchingUser({ userId: String(presence.userId), username: presence.username })
                            }
                          >
                            <Eye className="h-3.5 w-3.5 me-1" />
                            {t("settings-sessions.watch")}
                          </Button>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>{getPageLabel(presence.currentRoute)}</span>
                      <span>{formatTimeAgo(presence.lastSeen)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}

      {watchingUser && (
        <RemoteSupportWatchDialog
          userId={watchingUser.userId}
          username={watchingUser.username}
          onClose={() => setWatchingUser(null)}
        />
      )}
    </div>
  );
}

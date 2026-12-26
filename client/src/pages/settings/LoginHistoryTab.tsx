import type { Dispatch, SetStateAction } from "react";
import { DataTable } from "@/components/ui/data-table";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { SearchField } from "@/components/ui/search-field";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";

import { useQuery } from "@tanstack/react-query";
import { useDateFormat } from "@/contexts/DateFormatContext";
import type { SettingsLoginHistoryRow } from "./settingsTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsSessionsCatalog } from "@/i18n/catalog/settings-sessions";

/** Filters the list by user name. */
function UsernameFilter({
  filterUser,
  setFilterUser,
}: {
  filterUser: string;
  setFilterUser: Dispatch<SetStateAction<string>>;
}) {
  const { t } = useModuleTranslation(settingsSessionsCatalog);
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <SearchField
        placeholder={t("settings-sessions.filterByUsername")}
        value={filterUser}
        onValueChange={setFilterUser}
        wrapperClassName="w-full sm:w-48"
        data-testid="input-filter-username"
      />
    </div>
  );
}

export function LoginHistoryTab() {
  const { t, tNode } = useModuleTranslation(settingsSessionsCatalog);
  const { formatDisplayDate } = useDateFormat();
  const {
    data: history,
    isLoading,
    isError,
    refetch,
  } = useQuery<SettingsLoginHistoryRow[]>({
    queryKey: ["/api/login-history"],
  });

  const [filterUser, setFilterUser] = useState("");

  const filteredHistory =
    history?.filter((entry) => {
      if (!filterUser) return true;
      return entry.username.toLowerCase().includes(filterUser.toLowerCase());
    }) || [];

  if (isLoading) {
    return <LoadingState className="py-12" />;
  }

  if (isError && !history) {
    return (
      <ErrorState onAction={() => void refetch()} actionLabel={t("settings-sessions.tryAgain")} className="py-12" />
    );
  }

  return (
    <div className="space-y-4" data-testid="section-login-history">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h2 className="text-lg font-semibold" data-testid="text-login-history-title">
          {t("settings-sessions.loginHistory")}
        </h2>
        <UsernameFilter filterUser={filterUser} setFilterUser={setFilterUser} />
      </div>

      {filteredHistory.length === 0 ? (
        <EmptyState title={t("settings-sessions.noLoginHistoryFound")} className="py-8" />
      ) : (
        <Card>
          <DataTable
            data-testid="table-login-history"
            columns={[
              {
                id: "user",
                header: t("settings-sessions.user"),
                className: "font-medium",
                cellProps: (entry) => ({ "data-testid": `text-login-user-${entry.id}` }),
                cell: (entry) => entry.username,
              },
              {
                id: "company",
                header: t("settings-sessions.company"),
                className: "text-muted-foreground",
                cellProps: (entry) => ({ "data-testid": `text-login-company-${entry.id}` }),
                cell: (entry) => entry.companyName || "-",
              },
              {
                id: "date",
                header: t("settings-sessions.dateTime"),
                className: "text-muted-foreground",
                cellProps: (entry) => ({ "data-testid": `text-login-date-${entry.id}` }),
                cell: (entry) => {
                  const loginDate = new Date(entry.loginAt);
                  return `${formatDisplayDate(loginDate)} ${loginDate.toLocaleTimeString()}`;
                },
              },
              {
                id: "ip",
                header: t("settings-sessions.ipAddress"),
                className: "font-mono text-xs text-muted-foreground",
                cellProps: (entry) => ({ "data-testid": `text-login-ip-${entry.id}` }),
                cell: (entry) => entry.ipAddress || "-",
              },
              {
                id: "location",
                header: t("settings-sessions.location"),
                className: "text-muted-foreground",
                cellProps: (entry) => ({ "data-testid": `text-login-location-${entry.id}` }),
                cell: (entry) =>
                  [entry.city, entry.country].filter(Boolean).join(", ") || t("settings-sessions.unknown"),
              },
              {
                id: "device",
                header: t("settings-sessions.device"),
                className: "text-muted-foreground",
                cellProps: (entry) => ({ "data-testid": `text-login-device-${entry.id}` }),
                cell: (entry) =>
                  deviceLabels.find((label) => entry.userAgent?.includes(label)) ?? t("settings-sessions.unknown"),
              },
            ]}
            rows={filteredHistory}
            rowKey={(entry) => entry.id}
            rowProps={(entry) => ({ "data-testid": `row-login-${entry.id}` })}
          />
        </Card>
      )}

      <p className="text-xs text-muted-foreground">
        {tNode("settings-sessions.showingLastLoginEvents", { count: filteredHistory.length })}
      </p>
    </div>
  );
}

const deviceLabels = ["Mobile", "Tablet", "Windows", "Mac", "Linux", "Chrome", "Firefox"];

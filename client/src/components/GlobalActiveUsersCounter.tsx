import { useQuery } from "@tanstack/react-query";
import { Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { API } from "@/lib/api/endpoints";
import { apiRequest } from "@/lib/queryClient";
import { visibleTabInterval } from "@/lib/queryPolicies";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { panelsCatalog, panelsText } from "@/i18n/catalog/panels";

type ActiveUser = { name: string | null; companyName: string | null };

// Two fixed-width columns fit the phone-sized popover, so the rows stay side by side (no phone cards).
const activeUserColumns: DataTableColumn<ActiveUser>[] = [
  {
    id: "name",
    get header() {
      return panelsText("panels.name");
    },
    width: "50%",
    value: (user) => user.name || panelsText("panels.nameNotSet"),
    className: "break-words font-medium",
  },
  {
    id: "company",
    get header() {
      return panelsText("panels.company2");
    },
    width: "50%",
    value: (user) => user.companyName || "No company selected",
    className: "break-words text-muted-foreground",
  },
];

// Presence itself refreshes every 90 s (3-minute expiry), so polling the count
// faster adds requests, not accuracy. Opening the popover refetches.
const ACTIVE_USERS_POLL_MS = 60_000;

export function GlobalActiveUsersCounter({ viewer, role }: { viewer: string; role: string }) {
  const { t, tNode } = useModuleTranslation(panelsCatalog);
  const { data, isError, isPaused, refetch } = useQuery<ActiveUser[]>({
    // Do not reuse the company-specific Watch query or a different viewer's data.
    queryKey: ["global-active-users-summary", viewer, role],
    queryFn: async () => loadActiveUsers(),
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchInterval: visibleTabInterval(ACTIVE_USERS_POLL_MS),
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });

  const unavailable = isError || isPaused;
  const activeUsers = unavailable || !Array.isArray(data) ? undefined : data;
  const count = activeUsers?.length;
  const label = count === undefined ? t("panels.activeUsers") : t("panels.activeUsers2", { count: String(count) });

  return (
    <Popover
      onOpenChange={(open) => {
        if (open && !isPaused) void refetch();
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          data-testid="button-global-active-users"
          aria-label={label}
          title={label}
          className="h-10 shrink-0 gap-1 px-1.5 sm:h-8 sm:px-2"
        >
          <Users className="h-4 w-4 shrink-0 text-success-soft-foreground" aria-hidden="true" />
          <span className="text-xs font-semibold tabular-nums">{count ?? "—"}</span>{" "}
          <span className="hidden text-xs xl:inline">{t("panels.activeUsers")}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        collisionPadding={8}
        className="w-[min(20rem,calc(100vw-1rem))] p-0"
        aria-label={t("panels.activeUsersAcrossAll")}
        data-testid="global-active-users-list"
      >
        <div className="border-b px-3 py-2.5 text-sm font-semibold">
          {tNode("panels.activeUsers3", { value: count === undefined ? "" : ` (${count})` })}
        </div>
        {unavailable ? (
          <p className="p-3 text-sm text-muted-foreground">{t("panels.activeUsersUnavailable")}</p>
        ) : activeUsers === undefined ? (
          <p className="p-3 text-sm text-muted-foreground">{t("panels.loadingActiveUsers")}</p>
        ) : activeUsers.length === 0 ? (
          <p className="p-3 text-sm text-muted-foreground">{t("panels.noActiveUsers")}</p>
        ) : (
          <DataTable
            columns={activeUserColumns}
            rows={activeUsers}
            rowKey={(_user, index) => index}
            mobileLayout="scroll"
            className="table-fixed"
            maxHeight="min(24rem,50dvh)"
            density="compact"
            scrollLabel={t("panels.activeUsers")}
          />
        )}
      </PopoverContent>
    </Popover>
  );
}

async function loadActiveUsers() {
  const response = await apiRequest("GET", API.userPresence.globalSummary.path);
  return response.json();
}

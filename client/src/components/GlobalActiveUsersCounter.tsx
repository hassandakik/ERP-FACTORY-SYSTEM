import { useQuery } from "@tanstack/react-query";
import { Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { API } from "@/lib/api/endpoints";
import { apiRequest } from "@/lib/queryClient";
import { visibleTabInterval } from "@/lib/queryPolicies";

type ActiveUser = { name: string | null; companyName: string | null };

// Two fixed-width columns fit the phone-sized popover, so the rows stay side by side (no phone cards).
const activeUserColumns: DataTableColumn<ActiveUser>[] = [
  {
    id: "name",
    header: "Name",
    width: "50%",
    value: (user) => user.name || "Name not set",
    className: "break-words font-medium",
  },
  {
    id: "company",
    header: "Company",
    width: "50%",
    value: (user) => user.companyName || "No company selected",
    className: "break-words text-muted-foreground",
  },
];

// Presence itself refreshes every 90 s (3-minute expiry), so polling the count
// faster adds requests, not accuracy. Opening the popover refetches.
const ACTIVE_USERS_POLL_MS = 60_000;

export function GlobalActiveUsersCounter({ viewer, role }: { viewer: string; role: string }) {
  const { data, isError, isPaused, refetch } = useQuery<ActiveUser[]>({
    // Do not reuse the company-specific Watch query or a different viewer's data.
    queryKey: ["global-active-users-summary", viewer, role],
    queryFn: async () => {
      // Route through the shared request layer (credentials + no-store read
      // handling) instead of a raw fetch; behavior is unchanged.
      const response = await apiRequest("GET", API.userPresence.globalSummary.path);
      return response.json();
    },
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
  const label = count === undefined ? "Active users" : `${count} active users`;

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
          <span className="hidden text-xs xl:inline">Active users</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        collisionPadding={8}
        className="w-[min(20rem,calc(100vw-1rem))] p-0"
        aria-label="Active users across all companies"
        data-testid="global-active-users-list"
      >
        <div className="border-b px-3 py-2.5 text-sm font-semibold">
          Active users{count === undefined ? "" : ` (${count})`}
        </div>
        {unavailable ? (
          <p className="p-3 text-sm text-muted-foreground">Active users unavailable.</p>
        ) : activeUsers === undefined ? (
          <p className="p-3 text-sm text-muted-foreground">Loading active users…</p>
        ) : activeUsers.length === 0 ? (
          <p className="p-3 text-sm text-muted-foreground">No active users.</p>
        ) : (
          <DataTable
            columns={activeUserColumns}
            rows={activeUsers}
            rowKey={(_user, index) => index}
            mobileLayout="scroll"
            className="table-fixed"
            maxHeight="min(24rem,50dvh)"
            density="compact"
            scrollLabel="Active users"
          />
        )}
      </PopoverContent>
    </Popover>
  );
}

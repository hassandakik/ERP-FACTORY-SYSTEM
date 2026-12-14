import { useQuery } from "@tanstack/react-query";
import { Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DataTable } from "@/components/ui/data-table";
import { API } from "@/lib/api/endpoints";
import { apiRequest } from "@/lib/queryClient";
import { visibleTabInterval } from "@/lib/queryPolicies";

type ActiveUser = { name: string | null; companyName: string | null };

const ACTIVE_USER_COLUMNS = [
  {
    id: "name",
    header: "Name",
    className: "break-words font-medium",
    cell: (user: ActiveUser) => user.name || "Name not set",
  },
  {
    id: "company",
    header: "Company",
    className: "break-words text-muted-foreground",
    cell: (user: ActiveUser) => user.companyName || "No company selected",
  },
];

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
    refetchInterval: visibleTabInterval(15_000),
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
            rows={activeUsers}
            rowKey={(_user, index) => index}
            columns={ACTIVE_USER_COLUMNS}
            mobileLayout="scroll"
            maxHeight="min(24rem,50dvh)"
            className="table-fixed text-sm"
            wrapperClassName="rounded-none border-0"
          />
        )}
      </PopoverContent>
    </Popover>
  );
}

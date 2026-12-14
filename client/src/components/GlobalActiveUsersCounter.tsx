import { useQuery } from "@tanstack/react-query";
import { Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { visibleTabInterval } from "@/lib/queryPolicies";

type ActiveUser = { name: string | null; companyName: string | null };

// Two fixed-width columns (data-mobile-matrix) fit the phone-sized popover, so the rows stay side by side.
function HeaderCell({ children }: { children: string }) {
  return (
    <th scope="col" className="px-3 py-2 text-start font-medium">
      {children}
    </th>
  );
}
const companyCellClass = "break-words px-3 py-2 text-muted-foreground";

export function GlobalActiveUsersCounter({ viewer, role }: { viewer: string; role: string }) {
  const { data, isError, isPaused, refetch } = useQuery<ActiveUser[]>({
    // Do not reuse the company-specific Watch query or a different viewer's data.
    queryKey: ["global-active-users-summary", viewer, role],
    queryFn: async ({ signal }) => {
      const response = await fetch("/api/user-presence?view=global-summary", {
        credentials: "include",
        cache: "no-store",
        signal,
      });
      if (!response.ok) throw new Error("Unable to load active users.");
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
          <Users className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          <span className="text-xs font-semibold tabular-nums">{count ?? "—"}</span>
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
          <div className="max-h-[min(24rem,50dvh)] overflow-y-auto">
            <table className="w-full table-fixed text-sm" data-mobile-matrix>
              <thead className="sticky top-0 bg-popover text-xs text-muted-foreground">
                <tr>
                  <HeaderCell>Name</HeaderCell>
                  <HeaderCell>Company</HeaderCell>
                </tr>
              </thead>
              <tbody className="divide-y">
                {activeUsers.map(({ name, companyName }, index) => (
                  <tr key={index}>
                    <td className="break-words px-3 py-2 font-medium">{name || "Name not set"}</td>
                    <td className={companyCellClass}>{companyName || "No company selected"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

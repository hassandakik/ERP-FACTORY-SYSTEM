import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { StaffOrderQuery } from "@shared/retailOnlineOrderStaffContract";

const statuses: StaffOrderQuery["status"][] = [
  "pending",
  "approved",
  "rejected",
  "cancelled",
  "expired",
  "completed",
  "all",
];

/** The online-order inbox filters: a status list, a reference search applied on submit, and a refresh button. */
export function RetailOnlineOrdersFilters({
  status,
  initialSearch,
  refreshing,
  onStatusChange,
  onSearch,
  onRefresh,
}: {
  status: StaffOrderQuery["status"];
  initialSearch: string;
  refreshing: boolean;
  onStatusChange: (status: StaffOrderQuery["status"]) => void;
  onSearch: (query: string) => void;
  onRefresh: () => void;
}) {
  const [search, setSearch] = useState(initialSearch);
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="text-sm">
        Status
        <select
          className="block rounded-md border bg-background p-2"
          value={status}
          onChange={(event) => onStatusChange(event.target.value as StaffOrderQuery["status"])}
        >
          {statuses.map((s) => (
            <option key={s} value={s}>
              {s[0].toUpperCase() + s.slice(1)}
            </option>
          ))}
        </select>
      </label>
      <form
        className="flex min-w-0 flex-1 flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          onSearch(search.trim());
        }}
      >
        <label className="min-w-0 flex-1 text-sm">
          Customer, phone or reference
          <input
            className="block w-full rounded-md border bg-background p-2"
            maxLength={120}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <Button type="submit" variant="outline">
          Search
        </Button>
      </form>
      <Button variant="outline" size="icon" aria-label="Refresh inbox" disabled={refreshing} onClick={onRefresh}>
        <RefreshCw className="h-4 w-4" />
      </Button>
    </div>
  );
}

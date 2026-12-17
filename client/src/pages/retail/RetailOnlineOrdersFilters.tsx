// Extracted from ./RetailOnlineOrdersButton.tsx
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

/** Status filter, customer search and refresh for the online-order inbox (a list browser, not a data-entry form). */
export function RetailOnlineOrdersFilters({
  status,
  search,
  refreshing,
  onStatusChange,
  onSearchChange,
  onSearch,
  onRefresh,
}: {
  status: StaffOrderQuery["status"];
  search: string;
  refreshing: boolean;
  onStatusChange: (status: StaffOrderQuery["status"]) => void;
  onSearchChange: (search: string) => void;
  onSearch: () => void;
  onRefresh: () => void;
}) {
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
          onSearch();
        }}
      >
        <label className="min-w-0 flex-1 text-sm">
          Customer, phone or reference
          <input
            className="block w-full rounded-md border bg-background p-2"
            maxLength={120}
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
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

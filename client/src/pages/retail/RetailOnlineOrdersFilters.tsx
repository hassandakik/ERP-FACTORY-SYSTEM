// Extracted from ./RetailOnlineOrdersButton.tsx
import { CodeLabel } from "@/components/CodeLabel";
import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@/components/ui/dropdown-menu";
import { SearchField } from "@/components/ui/search-field";
import type { StaffOrderQuery } from "@shared/retailOnlineOrderStaffContract";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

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
  initialOrder,
  refreshing,
  onStatusChange,
  onSearch,
  onRefresh,
}: {
  status: StaffOrderQuery["status"];
  initialOrder: string;
  refreshing: boolean;
  onStatusChange: (status: StaffOrderQuery["status"]) => void;
  onSearch: (term: string) => void;
  onRefresh: () => void;
}) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  return (
    <div className="flex flex-wrap items-end gap-2">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" type="button">
            {tNode("retail.orderFilters.status", { status })}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuRadioGroup
            value={status}
            onValueChange={(value) => {
              const next = statuses.find((item) => item === value);
              if (next) onStatusChange(next);
            }}
          >
            {statuses.map((s) => (
              <DropdownMenuRadioItem key={s} value={s}>
                <CodeLabel code={s} />
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <OrderSearch initialOrder={initialOrder} onSearch={onSearch} />
      <Button
        variant="outline"
        size="icon"
        aria-label={t("retail.orderFilters.refreshInbox")}
        disabled={refreshing}
        onClick={onRefresh}
      >
        <RefreshCw className="h-4 w-4" />
      </Button>
    </div>
  );
}

function OrderSearch({ initialOrder, onSearch }: { initialOrder: string; onSearch: (term: string) => void }) {
  const { t } = useModuleTranslation(retailCatalog);

  const [search, setSearch] = useState(initialOrder);
  const submit = () => onSearch(search.trim());
  return (
    <div role="search" className="flex min-w-0 flex-1 flex-wrap items-end gap-2">
      <div className="min-w-0 flex-1 text-sm">
        <label htmlFor="online-order-search">{t("retail.orderFilters.customerPhoneOrReference")}</label>
        <SearchField
          id="online-order-search"
          aria-label={t("retail.orderFilters.customerPhoneOrReference")}
          maxLength={120}
          value={search}
          onValueChange={setSearch}
          propagateEscape
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              submit();
            }
          }}
        />
      </div>
      <Button type="button" variant="outline" onClick={submit}>
        {t("retail.orderFilters.search")}
      </Button>
    </div>
  );
}

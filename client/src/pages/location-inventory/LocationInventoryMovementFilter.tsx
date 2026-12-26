import { BrowseRangeNavigation } from "@/components/ui/browse-date-navigation";
import { ArrowUpDown, ArrowRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { InventoryLocation as Location } from "./locationInventoryTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";

interface LocationInventoryMovementFilterProps {
  selectedLocationLocal: Location | null;
  viewAllItems: boolean;
  fromDate: string;
  setFromDate: (v: string) => void;
  asOfDate: string;
  setAsOfDate: (v: string) => void;
}

export function LocationInventoryMovementFilter({
  selectedLocationLocal,
  viewAllItems,
  fromDate,
  setFromDate,
  asOfDate,
  setAsOfDate,
}: LocationInventoryMovementFilterProps) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  if (!selectedLocationLocal || viewAllItems) return null;

  return (
    // Phones: label row, then From | To side by side (the inline labels become field labels).
    <div className="mx-2 mt-2 grid shrink-0 grid-cols-2 items-center gap-2 rounded-2xl border border-violet-200/80 bg-blue-50/80 p-3 shadow-sm dark:border-violet-500/20 dark:bg-card sm:mx-6 sm:flex sm:flex-wrap sm:gap-3 sm:px-4 sm:py-3">
      <div className="col-span-2 flex shrink-0 items-center gap-2 sm:col-span-1 sm:me-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-500/10 text-violet-700 dark:text-violet-300">
          <ArrowUpDown className="h-4 w-4" />
        </span>
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          {t("location-inventory.movement2")}
        </span>
      </div>
      <span className="text-xs text-muted-foreground max-sm:hidden">{t("location-inventory.from")}</span>
      <BrowseRangeNavigation
        from={fromDate}
        to={asOfDate}
        onChange={(from, to) => {
          setFromDate(from);
          setAsOfDate(to);
        }}
        scopeKey="location-inventory-movement"
      >
        <div className="flex min-w-0 flex-wrap items-end gap-2">
          <div className="relative">
            <Input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="h-9 w-full rounded-xl border-violet-200/80 bg-background/90 text-sm shadow-sm dark:border-violet-500/20 dark:bg-slate-950/40 sm:w-40"
              aria-label={t("location-inventory.movementFrom")}
              data-testid="input-from-date"
            />
          </div>
          <ArrowRight className="h-3.5 w-3.5 text-muted-foreground shrink-0 max-sm:hidden rtl:-scale-x-100" />
          <span className="text-xs text-muted-foreground max-sm:hidden">{t("location-inventory.to")}</span>
          <div className="relative">
            <Input
              type="date"
              value={asOfDate}
              onChange={(e) => setAsOfDate(e.target.value)}
              className="h-9 w-full rounded-xl border-violet-200/80 bg-background/90 text-sm shadow-sm dark:border-violet-500/20 dark:bg-slate-950/40 sm:w-40"
              aria-label={t("location-inventory.movementTo")}
              data-testid="input-to-date"
            />
          </div>
        </div>
      </BrowseRangeNavigation>
      {(fromDate || asOfDate) && (
        <Button
          variant="ghost"
          size="sm"
          className="col-span-2 h-9 gap-1 rounded-xl px-3 text-xs text-violet-700 hover:bg-violet-500/10 dark:text-violet-300 sm:col-span-1"
          onClick={() => {
            setFromDate("");
            setAsOfDate("");
          }}
        >
          <X className="h-3 w-3" /> {t("location-inventory.clear")}
        </Button>
      )}
    </div>
  );
}

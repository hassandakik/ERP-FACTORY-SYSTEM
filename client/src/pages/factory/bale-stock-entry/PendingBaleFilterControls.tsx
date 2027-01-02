import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";
import { emptyPendingBaleFilters, type PendingBaleFilters } from "./pendingBaleFilters";

export function usePendingBaleFilters(clearSelection: () => void) {
  const [filters, setFilters] = useState(emptyPendingBaleFilters);
  return {
    filters,
    changeFilters: (next: PendingBaleFilters) => {
      setFilters(next);
      clearSelection();
    },
  };
}

export function PendingBaleFilterControls({ filters, changeFilters }: ReturnType<typeof usePendingBaleFilters>) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className="space-y-1">
        <span className="text-sm font-medium">{t("factory-production.fromDate")}</span>
        <Input
          type="date"
          value={filters.from}
          max={filters.to || undefined}
          onChange={(event) => changeFilters({ ...filters, from: event.target.value })}
        />
      </label>
      <label className="space-y-1">
        <span className="text-sm font-medium">{t("factory-production.toDate")}</span>
        <Input
          type="date"
          value={filters.to}
          min={filters.from || undefined}
          onChange={(event) => changeFilters({ ...filters, to: event.target.value })}
        />
      </label>
      <label className="space-y-1 min-w-48 flex-1 max-w-sm">
        <span className="text-sm font-medium">{t("factory-production.itemName")}</span>
        <Input
          value={filters.item}
          placeholder={t("factory-production.searchProduct")}
          onChange={(event) => changeFilters({ ...filters, item: event.target.value })}
        />
      </label>
      <Button
        variant="outline"
        disabled={!filters.from && !filters.to && !filters.item}
        onClick={() => changeFilters(emptyPendingBaleFilters)}
      >
        {t("factory-production.clearFilters")}
      </Button>
    </div>
  );
}

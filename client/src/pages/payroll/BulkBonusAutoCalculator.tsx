// Extracted from ./BulkBonusDialog.tsx
import { Select, SelectContent, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Loader2, RefreshCw } from "lucide-react";
import { SellingLocationOptions } from "./PayrollFields";
import type { BulkDialogsProps } from "./BulkDialogsTypes";
import type { BulkBonusAutoCalc } from "./useBulkBonus";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

export function BulkBonusAutoCalculator({
  auto,
  locations,
  allCompanyLocations,
}: { auto: BulkBonusAutoCalc } & Pick<BulkDialogsProps, "locations" | "allCompanyLocations">) {
  const { t } = useModuleTranslation(payrollCatalog);
  const {
    bulkBonusAutoMonth,
    setBulkBonusAutoMonth,
    bulkBonusAutoStart,
    setBulkBonusAutoStart,
    bulkBonusAutoEnd,
    setBulkBonusAutoEnd,
    autoCalculateBonuses,
    bulkBonusAutoLoading,
    bulkBonusAutoPctLocationId,
    setBulkBonusAutoPctLocationId,
  } = auto;
  return (
    <div className="border rounded-md p-3 space-y-2 bg-muted/30">
      <p className="text-sm font-medium">{t("payroll.autoCalculateSaved")}</p>
      <div className="flex flex-wrap gap-2 items-center">
        <Button
          type="button"
          size="sm"
          variant={bulkBonusAutoMonth === "thisMonth" ? "default" : "outline"}
          onClick={() => setBulkBonusAutoMonth("thisMonth")}
        >
          {t("payroll.month")}
        </Button>
        <Button
          type="button"
          size="sm"
          variant={bulkBonusAutoMonth === "custom" ? "default" : "outline"}
          onClick={() => setBulkBonusAutoMonth("custom")}
        >
          {t("payroll.custom")}
        </Button>
        {bulkBonusAutoMonth === "custom" && (
          <>
            <Input
              type="date"
              className="h-8 w-36 text-sm"
              aria-label={t("payroll.startDate")}
              value={bulkBonusAutoStart}
              onChange={(e) => setBulkBonusAutoStart(e.target.value)}
            />
            <Input
              type="date"
              className="h-8 w-36 text-sm"
              aria-label={t("payroll.endDate")}
              value={bulkBonusAutoEnd}
              onChange={(e) => setBulkBonusAutoEnd(e.target.value)}
            />
          </>
        )}
        <Button
          type="button"
          size="sm"
          onClick={autoCalculateBonuses}
          disabled={bulkBonusAutoLoading}
          data-testid="button-auto-calculate-bonuses"
        >
          {bulkBonusAutoLoading ? (
            <Loader2 className="h-4 w-4 me-1 animate-spin" />
          ) : (
            <RefreshCw className="h-4 w-4 me-1" />
          )}
          {t("payroll.calculateAll")}
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground whitespace-nowrap">{t("payroll.salesLocation")}</span>
        <Select value={bulkBonusAutoPctLocationId} onValueChange={setBulkBonusAutoPctLocationId}>
          <SelectTrigger
            className="h-7 text-xs w-44"
            aria-label={t("payroll.salesLocation")}
            data-testid="select-bulk-bonus-pct-location"
          >
            <SelectValue placeholder={t("payroll.selectBonus")} />
          </SelectTrigger>
          <SelectContent>
            <SellingLocationOptions locations={locations} allCompanyLocations={allCompanyLocations} />
          </SelectContent>
        </Select>
        {bulkBonusAutoPctLocationId && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            onClick={() => setBulkBonusAutoPctLocationId("")}
          >
            {t("payroll.clear")}
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{t("payroll.perUnitBaleRates")}</p>
    </div>
  );
}

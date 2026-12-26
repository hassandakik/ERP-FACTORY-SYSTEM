import type { MessageParams } from "@shared/i18n/messageFormat";
import { BrowseMonthSetNavigation } from "@/components/ui/browse-date-navigation";
import { X } from "lucide-react";

import { type ApplicationMessageKey } from "@/i18n/applicationTranslations";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

export function MonthlyProductionMonthPicker({
  mode,
  pickedMonths,
  saving,
  draggingId,
  moveItemId,
  setPickedMonths,
  setMode,
  t,
  monthLabel,
}: {
  mode: "all" | "selected";
  pickedMonths: string[];
  saving: boolean;
  draggingId: number | null;
  moveItemId: number | null;
  setPickedMonths: React.Dispatch<React.SetStateAction<string[]>>;
  setMode: React.Dispatch<React.SetStateAction<"all" | "selected">>;
  t: (key: ApplicationMessageKey, params?: MessageParams) => string;
  monthLabel: (month: string) => string;
}) {
  const { t: mt } = useModuleTranslation(factoryProductionCatalog);
  return (
    <BrowseMonthSetNavigation
      months={mode === "selected" ? pickedMonths : []}
      scopeKey="monthly-production-matrix"
      active={!saving && draggingId == null && !moveItemId}
      navigationLabel={mt("factory-production.displayedProductionMonths")}
      onChange={(next) => {
        setPickedMonths(next);
        setMode("selected");
      }}
    >
      {mode === "all" ? (
        <span className="text-sm font-medium">{t("monthlyProduction.allMonths")}</span>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5">
          {pickedMonths.length === 0 && (
            <span className="text-sm text-muted-foreground">{t("monthlyProduction.addMonthHint")}</span>
          )}
          {pickedMonths.map((month) => (
            <button
              key={month}
              type="button"
              onClick={() => setPickedMonths((prev) => prev.filter((m) => m !== month))}
              className="inline-flex items-center gap-1 rounded-full border bg-muted px-2.5 py-1 text-xs hover:bg-accent"
            >
              {monthLabel(month)} <X className="h-3 w-3" aria-label={t("monthlyProduction.removeMonth")} />
            </button>
          ))}
        </div>
      )}
    </BrowseMonthSetNavigation>
  );
}

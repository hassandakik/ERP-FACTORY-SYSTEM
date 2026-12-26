import { Factory } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { useAdvancedRestrictionsState } from "./useAdvancedRestrictionsState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsUsersCatalog } from "@/i18n/catalog/settings-users";

type RestrictionsState = ReturnType<typeof useAdvancedRestrictionsState>;

/** One-click Pressing Operator preset: Factory-only Pressing Scan and Production Targets. */
export function PressingOperatorPresetCard({
  setHasErpAccess,
  setHasFactoryAccess,
  setPageAccess,
  setHiddenCostFields,
}: Pick<RestrictionsState, "setHasErpAccess" | "setHasFactoryAccess" | "setPageAccess" | "setHiddenCostFields">) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  return (
    <div className="rounded-lg border border-success-soft-border bg-success-soft p-3 space-y-2">
      <div className="flex items-center gap-2 text-sm font-medium">
        <Factory className="h-4 w-4 text-success-soft-foreground" />
        {t("settings-users.pressingOperatorAccess")}
      </div>
      <p className="text-xs text-muted-foreground">{t("settings-users.factoryOnlyAccessTo")}</p>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => {
          setHasErpAccess(false);
          setHasFactoryAccess(true);
          setPageAccess(new Set(PRESSING_OPERATOR_PAGES));
          setHiddenCostFields(withPressingOperatorTabs);
        }}
        data-testid="button-apply-pressing-operator-preset"
      >
        <Factory className="h-3.5 w-3.5 me-1" />
        {t("settings-users.applyPressingOperatorAccess")}
      </Button>
    </div>
  );
}

export const PRESSING_OPERATOR_PAGES = Object.freeze(["factory/stock-entry"]);
export function withPressingOperatorTabs(prev: string[]) {
  const next = new Set(prev);
  next.delete("hide_tab_stockentry_entry");
  next.delete("hide_tab_stockentry_production_targets");
  next.add("hide_tab_stockentry_history");
  next.add("hide_tab_stockentry_ground_scan");
  next.add("hide_tab_stockentry_daily_scan");
  return [...next];
}

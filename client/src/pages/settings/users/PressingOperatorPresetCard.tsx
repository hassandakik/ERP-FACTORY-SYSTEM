import { Factory } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { useAdvancedRestrictionsState } from "./useAdvancedRestrictionsState";

type RestrictionsState = ReturnType<typeof useAdvancedRestrictionsState>;

/** The only Factory page a Pressing Operator may open. */
export const PRESSING_OPERATOR_PAGES = ["factory/stock-entry"];

/** Shows only Pressing Scan and Production Targets inside Stock Entry; unrelated hidden fields are kept. */
export function withPressingOperatorTabs(hiddenCostFields: Iterable<string>): string[] {
  const next = new Set(hiddenCostFields);
  next.delete("hide_tab_stockentry_entry");
  next.delete("hide_tab_stockentry_production_targets");
  next.add("hide_tab_stockentry_history");
  next.add("hide_tab_stockentry_ground_scan");
  next.add("hide_tab_stockentry_daily_scan");
  return [...next];
}

/** One-click Pressing Operator preset: Factory-only Pressing Scan and Production Targets. */
export function PressingOperatorPresetCard({
  setHasErpAccess,
  setHasFactoryAccess,
  setPageAccess,
  setHiddenCostFields,
}: Pick<RestrictionsState, "setHasErpAccess" | "setHasFactoryAccess" | "setPageAccess" | "setHiddenCostFields">) {
  return (
    <div className="rounded-lg border border-success-soft-border bg-success-soft p-3 space-y-2">
      <div className="flex items-center gap-2 text-sm font-medium">
        <Factory className="h-4 w-4 text-success-soft-foreground" />
        Pressing Operator access
      </div>
      <p className="text-xs text-muted-foreground">
        Factory-only access to Pressing Scan and Production Targets. Other Factory pages and ERP access are disabled.
      </p>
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
        Apply Pressing Operator access
      </Button>
    </div>
  );
}

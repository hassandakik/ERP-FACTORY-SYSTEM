// Extracted from ./useFactoryDispatchOrderDashboardState.tsx
import { Activity, ChevronDown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { useFactoryDispatchOrderDashboardState } from "./useFactoryDispatchOrderDashboardState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

export function DispatchDashboardHistoryRows({
  date,
  expanded,
  historyRows,
  label,
  setExpanded,
}: Pick<
  ReturnType<typeof useFactoryDispatchOrderDashboardState>,
  "date" | "expanded" | "historyRows" | "label" | "setExpanded"
>) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="space-y-2">
      {historyRows.map((evt) => {
        const key = evt.source + ":" + evt.id;
        return (
          <div key={key} className="rounded-lg border border-border p-3 text-xs">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-brand-soft-foreground" />
                <span className="font-semibold">{label(evt.eventType)}</span>
                <Badge variant="outline">{label(evt.source)}</Badge>
              </div>
              <span className="text-muted-foreground">{date(evt.createdAt)}</span>
            </div>
            <div className="mt-1 text-muted-foreground">
              {evt.dispatchId
                ? `${t("factory-loading.tripId", { dispatchId: String(evt.dispatchId) })} `
                : `${t("factory-loading.orderWide")} `}
              {evt.actorUsername}
              {evt.reason ? ` ${t("factory-loading.reason", { reason: String(evt.reason) })}` : ""}
            </div>
            <button
              type="button"
              onClick={() => setExpanded(expanded === key ? null : key)}
              className="mt-2 inline-flex items-center gap-1 text-brand-soft-foreground hover:underline"
              aria-expanded={expanded === key}
            >
              <ChevronDown className="h-3.5 w-3.5" /> {t("factory-loading.originalEventDetails")}
            </button>
            {expanded === key && (
              <pre className="mt-2 max-h-60 overflow-auto rounded-lg bg-muted/60 p-2 text-[11px] leading-relaxed">
                {JSON.stringify(evt.details, null, 2)}
              </pre>
            )}
          </div>
        );
      })}
    </div>
  );
}

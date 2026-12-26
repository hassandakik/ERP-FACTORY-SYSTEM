// Extracted from ./OfflinePrepPanelContent.tsx
import { CheckCircle2, ChevronDown, ChevronUp, Package, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { type PrepProgress } from "@/lib/offlinePrep";
import { PACK_ICONS } from "./OfflinePrepPanelFormatRelativeTime";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { PrepPack } from "@/lib/offlinePrepBuildPacksHelpers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offlineWorkspaceCatalog } from "@/i18n/catalog/offline-workspace";

export function OfflinePrepDatasetDetails({
  detailsOpen,
  setDetailsOpen,
  packs,
  progress,
}: {
  detailsOpen: boolean;
  setDetailsOpen: Dispatch<SetStateAction<boolean>>;
  packs: PrepPack[];
  progress: PrepProgress;
}) {
  const { t } = useModuleTranslation(offlineWorkspaceCatalog);

  return (
    <Collapsible open={detailsOpen} onOpenChange={setDetailsOpen}>
      <CollapsibleTrigger asChild>
        <Button variant="ghost" size="sm" className="text-xs gap-1 h-7 px-2">
          {detailsOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          {detailsOpen ? t("offline-workspace.hide") : t("offline-workspace.show")}{" "}
          {t("offline-workspace.offlinePrepDatasetDetails.datasetDetails")}
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="mt-2 space-y-1 max-h-60 overflow-y-auto pe-1">
          {packs.map((pack) => {
            const packResults = progress.results.filter((r) => r.packId === pack.id);
            if (packResults.length === 0) return null;
            const Icon = PACK_ICONS[pack.id] ?? Package;
            return (
              <div key={pack.id}>
                <div className="flex items-center gap-1 text-xs font-semibold text-muted-foreground mt-2 mb-1">
                  <Icon className="h-3 w-3" />
                  {pack.label}
                </div>
                {packResults.map((r) => (
                  <div key={r.datasetId} className="flex items-center justify-between text-xs py-0.5 ps-4">
                    <div className="flex items-center gap-1.5">
                      {r.success ? (
                        <CheckCircle2 className="h-3 w-3 text-success-soft-foreground shrink-0" />
                      ) : (
                        <XCircle className="h-3 w-3 text-destructive shrink-0" />
                      )}
                      <span className={r.success ? "text-foreground" : "text-muted-foreground"}>{r.label}</span>
                    </div>
                    <span className="text-muted-foreground tabular-nums">
                      {r.success
                        ? t("offline-workspace.recordsComplete", {
                            count: String(r.count.toLocaleString()),
                            value: r.scope ? ` · ${r.scope}` : "",
                          })
                        : `${r.state ?? "failed"}${r.error ? ` · ${r.error}` : ""}${r.scope ? ` · ${r.scope}` : ""}`}
                    </span>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

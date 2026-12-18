// Extracted from ./OfflinePrepPanelContent.tsx
import { Package } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { type OfflineReadiness } from "@/lib/offlinePrep";
import { PACK_ICONS } from "./OfflinePrepPanelFormatRelativeTime";
import type { PrepPack } from "@/lib/offlinePrepBuildPacksHelpers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offlineWorkspaceCatalog } from "@/i18n/catalog/offline-workspace";

export function OfflinePrepPackSummaryGrid({ packs, readiness }: { packs: PrepPack[]; readiness: OfflineReadiness }) {
  const { t, tNode } = useModuleTranslation(offlineWorkspaceCatalog);

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {packs.map((pack) => {
        const summary = readiness.packSummary[pack.id];
        const Icon = PACK_ICONS[pack.id] ?? Package;
        const ok = !!summary && summary.count >= 0;
        return (
          <Card key={pack.id} className="bg-muted/30">
            <CardContent className="p-3 flex flex-col gap-1">
              <div className="flex items-center gap-1.5">
                <Icon className={`h-3.5 w-3.5 ${ok ? "text-success-soft-foreground" : "text-muted-foreground"}`} />
                <span className="text-xs font-medium">{pack.label.split(" (")[0]}</span>
              </div>
              <div className="text-xs text-muted-foreground">
                {ok ? (
                  <span className="text-success-soft-foreground font-medium">
                    {tNode("offline-workspace.offlinePrepPackSummaryGrid.records", {
                      count: summary.count.toLocaleString(),
                    })}
                  </span>
                ) : (
                  <span className="text-destructive">{t("offline-workspace.offlinePrepPackSummaryGrid.noData")}</span>
                )}
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

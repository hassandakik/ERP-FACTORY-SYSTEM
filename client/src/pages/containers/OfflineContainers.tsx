import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { Badge } from "@/components/ui/badge";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErpListTable } from "@/erp-core/ErpListTable";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { parseSavedContainers } from "./savedContainers";
import { formatDateTime } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containersCatalog } from "@/i18n/catalog/containers";

export function OfflineContainers({
  companyId,
  reads,
  now,
}: {
  companyId: number;
  reads: readonly SavedStockQueryRead[];
  now: number;
}) {
  const { t, tNode } = useModuleTranslation(containersCatalog);
  const saved = reads
    .map((read) => parseSavedContainers(read, now))
    .filter((read) => read !== null)
    .sort((a, b) => b.cachedAt - a.cachedAt)[0];
  return (
    <section className="flex flex-col gap-4 sm:p-4 md:p-6" aria-labelledby="offline-containers-heading">
      <div>
        <h2 className="text-xl font-semibold" id="offline-containers-heading">
          {uiLabel("containers")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("containers.savedActiveDirectory")}</p>
      </div>
      {!saved ? (
        <p role="status">{t("containers.activeContainers")}</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {tNode("containers.saved", { cachedAt: formatDateTime(saved.cachedAt) })}
          </p>
          {saved.containers.length === 0 ? (
            <p>{t("containers.noActiveContainers")}</p>
          ) : (
            <ErpListTable
              companyId={companyId}
              pageKey="containers"
              scrollLabel={t("containers.savedActiveContainers")}
            >
              <TableHeader>
                <TableRow>
                  <TableHead>{uiLabel("container")}</TableHead>
                  <TableHead>{uiLabel("status")}</TableHead>
                  <TableHead>{uiLabel("importDate")}</TableHead>
                  <TableHead>ETA</TableHead>
                  <TableHead>{uiLabel("item")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {saved.containers.map((container) => (
                  <TableRow key={container.id}>
                    <TableCell className="font-mono font-medium">{container.containerNumber}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{container.status}</Badge>
                    </TableCell>
                    <TableCell>{container.importDate}</TableCell>
                    <TableCell>{container.eta ?? "—"}</TableCell>
                    <TableCell>{container.itemName ?? "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </ErpListTable>
          )}
        </>
      )}
    </section>
  );
}

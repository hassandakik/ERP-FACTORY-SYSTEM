import { Badge } from "@/components/ui/badge";
import { formatDateTime, formatNumber } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";
import type { ReferenceLookupResult } from "./types";

export function PendingBaleReferenceCard({ bale }: { bale: NonNullable<ReferenceLookupResult["pendingBale"]> }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <section className="rounded-lg border p-5 space-y-3">
      <Badge variant="outline">{t("factory-production.pendingBales")}</Badge>
      <div className="text-lg font-semibold font-mono">{bale.referenceNumber}</div>
      <div>
        {bale.details.productName} · {bale.details.articleCode}
      </div>
      <div>
        {t("factory-production.totalKg")}: {formatNumber(Number(bale.details.weightKg))}
      </div>
      <div>
        {t("factory-production.pendingWorker")}: {bale.details.workerName}
      </div>
      <div>{formatDateTime(bale.createdAt)}</div>
    </section>
  );
}

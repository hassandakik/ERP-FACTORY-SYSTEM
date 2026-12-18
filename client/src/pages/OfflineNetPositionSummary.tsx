import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { API } from "@/lib/api/endpoints";
import { formatDateTime } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { savedReportCatalog } from "@/i18n/catalog/saved-report";

const BASIS = "net-position-canonical-v3-3868";
type Summary = {
  basisVersion: string;
  companyId: number;
  currency: "USD";
  asOf: string;
  forUsTotal: number;
  onUsTotal: number;
  netPosition: number;
  netPositionLabel: string;
  capturedAt: string;
};

function parse(read: SavedStockQueryRead, companyId: number, now: number): Summary | null {
  if (
    read.page !== "/net-position-details" ||
    read.expiresAt <= now ||
    read.cachedAt > now ||
    !Array.isArray(read.variants) ||
    read.variants.length
  )
    return null;
  const url = new URL(read.label, "https://offline.invalid");
  if (
    url.pathname !== API.offlineReports.netPositionSummary.path ||
    url.searchParams.get("currency") !== "USD" ||
    [...url.searchParams.keys()].some((key) => !["currency", "toDate"].includes(key))
  )
    return null;
  try {
    const value = JSON.parse(read.body) as Partial<Summary>;
    const requestedDate = url.searchParams.get("toDate");
    if (
      value.basisVersion !== BASIS ||
      value.companyId !== companyId ||
      value.currency !== "USD" ||
      typeof value.asOf !== "string" ||
      (requestedDate !== null && value.asOf !== requestedDate) ||
      typeof value.capturedAt !== "string" ||
      !Number.isFinite(Date.parse(value.capturedAt)) ||
      ![value.forUsTotal, value.onUsTotal, value.netPosition].every(Number.isFinite) ||
      typeof value.netPositionLabel !== "string"
    )
      return null;
    return value as Summary;
  } catch {
    return null;
  }
}

export function OfflineNetPositionSummary({
  companyId,
  reads,
  now,
}: {
  companyId: number;
  reads: readonly SavedStockQueryRead[];
  now: number;
}) {
  const { t, tNode } = useModuleTranslation(savedReportCatalog);

  const saved = reads
    .map((read) => parse(read, companyId, now))
    .filter((read): read is Summary => read !== null)
    .sort((a, b) => Date.parse(b.capturedAt) - Date.parse(a.capturedAt))[0];
  return (
    <section className="space-y-4 sm:p-4 md:p-6" aria-labelledby="offline-net-position-heading">
      <h2 id="offline-net-position-heading" className="text-xl font-semibold">
        {t("saved.position.netPosition")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("saved.position.usdScope")}</p>
      {!saved ? (
        <p role="status">{t("saved.position.unavailable")}</p>
      ) : (
        <>
          <p>
            {tNode("saved.position.asOfCaptured", {
              asOf: saved.asOf,
              capturedAt: formatDateTime(saved.capturedAt),
            })}
          </p>
          <dl className="grid gap-3 sm:grid-cols-3">
            <div>
              <dt>{t("saved.position.forUs")}</dt>
              <dd>{saved.forUsTotal}</dd>
            </div>
            <div>
              <dt>{t("saved.position.onUs")}</dt>
              <dd>{saved.onUsTotal}</dd>
            </div>
            <div>
              <dt>{t("saved.position.netPosition2")}</dt>
              <dd>{saved.netPosition}</dd>
            </div>
          </dl>
          <p>{saved.netPositionLabel}</p>
        </>
      )}
    </section>
  );
}

import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { formatDateTime } from "@/lib/format";
import { offlineApi } from "@/lib/api/offlineEndpoints";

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
    url.pathname !== offlineApi.offlineNetPositionSummary ||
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
  const saved = reads
    .map((read) => parse(read, companyId, now))
    .filter((read): read is Summary => read !== null)
    .sort((a, b) => Date.parse(b.capturedAt) - Date.parse(a.capturedAt))[0];
  return (
    <section className="space-y-4 sm:p-4 md:p-6" aria-labelledby="offline-net-position-heading">
      <h2 id="offline-net-position-heading" className="text-xl font-semibold">
        Net Position
      </h2>
      <p className="text-sm text-muted-foreground">
        Saved authoritative USD summary · read only. Details, reconciliation, exports, currency conversion, and period
        differences require a connection.
      </p>
      {!saved ? (
        <p role="status">A current-basis Net Position summary wasn’t saved for this company and date.</p>
      ) : (
        <>
          <p>
            As of {saved.asOf} · captured {formatDateTime(saved.capturedAt)}
          </p>
          <dl className="grid gap-3 sm:grid-cols-3">
            <div>
              <dt>For us</dt>
              <dd>{saved.forUsTotal}</dd>
            </div>
            <div>
              <dt>On us</dt>
              <dd>{saved.onUsTotal}</dd>
            </div>
            <div>
              <dt>Net position</dt>
              <dd>{saved.netPosition}</dd>
            </div>
          </dl>
          <p>{saved.netPositionLabel}</p>
        </>
      )}
    </section>
  );
}

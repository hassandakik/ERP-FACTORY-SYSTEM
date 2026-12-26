import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { API } from "@/lib/api/endpoints";
import { formatDateTime, formatNumber } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offlineWorkspaceCatalog } from "@/i18n/catalog/offline-workspace";

export type LedgerPeriodRoute = { accountId: number; year: number; month: number };
type Saved = {
  account: { id: number; code: string; name: string };
  monthName: string;
  opening: number;
  debit: number;
  credit: number;
  closing: number;
  cachedAt: number;
};
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const amount = (value: number) => formatNumber(Math.abs(value), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const side = (value: number) => (value === 0 ? "—" : value > 0 ? "Cr" : "Dr");

export function parseOfflineLedgerPeriodRoute(path: string, search = ""): LedgerPeriodRoute | null {
  if (search) return null;
  const match = /^\/ledger-vouchers\/(\d+)\/(\d{4})\/(\d{1,2})$/.exec(path);
  if (!match) return null;
  const accountId = Number(match[1]),
    year = Number(match[2]),
    month = Number(match[3]);
  return Number.isSafeInteger(accountId) && accountId > 0 && year >= 2000 && year <= 2100 && month >= 1 && month <= 12
    ? { accountId, year, month }
    : null;
}

function parsePeriodDates(read: SavedStockQueryRead, route: LedgerPeriodRoute) {
  const url = new URL(read.label, "https://offline.invalid");
  const api = `${API.reports.ledgerVouchers.path}/${route.accountId}/${route.year}/${route.month}`;
  if (
    url.origin !== "https://offline.invalid" ||
    url.pathname !== api ||
    url.hash ||
    [...url.searchParams.keys()].some((key) => !["startDate", "endDate"].includes(key))
  )
    return null;
  const startDate = url.searchParams.get("startDate"),
    endDate = url.searchParams.get("endDate");
  const monthStart = `${route.year}-${String(route.month).padStart(2, "0")}-01`;
  const monthEnd = new Date(Date.UTC(route.year, route.month, 0)).toISOString().slice(0, 10);
  if (
    startDate !== monthStart ||
    endDate !== monthEnd ||
    url.searchParams.getAll("startDate").length !== 1 ||
    url.searchParams.getAll("endDate").length !== 1
  )
    return null;
  return { startDate, endDate };
}

function parseSaved(read: SavedStockQueryRead, route: LedgerPeriodRoute, companyId: number, now: number): Saved | null {
  const page = `/ledger-vouchers/${route.accountId}/${route.year}/${route.month}`;
  if (
    read.page !== page ||
    read.expiresAt <= now ||
    read.cachedAt > now ||
    !Array.isArray(read.variants) ||
    read.variants.length
  )
    return null;
  try {
    const dates = parsePeriodDates(read, route);
    if (!dates) return null;
    const { startDate, endDate } = dates;
    const value = JSON.parse(read.body) as Record<string, unknown>,
      account = value.account as Record<string, unknown> | null,
      totals = value.totals as Record<string, unknown> | null;
    if (
      !account ||
      !totals ||
      value.companyId !== companyId ||
      value.startDate !== startDate ||
      value.endDate !== endDate ||
      value.year !== route.year ||
      value.month !== route.month ||
      account.id !== route.accountId ||
      typeof account.code !== "string" ||
      typeof account.name !== "string" ||
      typeof value.monthName !== "string" ||
      ![value.openingBalance, totals.debit, totals.credit, value.closingBalance].every(finite)
    )
      return null;
    return {
      account: account as Saved["account"],
      monthName: value.monthName,
      opening: value.openingBalance as number,
      debit: totals.debit as number,
      credit: totals.credit as number,
      closing: value.closingBalance as number,
      cachedAt: read.cachedAt,
    };
  } catch {
    return null;
  }
}

export function OfflineLedgerPeriodSummary({
  companyId,
  reads,
  now,
  route,
}: {
  companyId: number;
  reads: readonly SavedStockQueryRead[];
  now: number;
  route: LedgerPeriodRoute;
}) {
  const { t, tNode } = useModuleTranslation(offlineWorkspaceCatalog);
  const saved = reads
    .map((read) => parseSaved(read, route, companyId, now))
    .filter((value) => value !== null)
    .sort((a, b) => b.cachedAt - a.cachedAt)[0];
  return (
    <section className="space-y-4 sm:p-4 md:p-6" aria-labelledby="offline-ledger-period-heading">
      <h2 id="offline-ledger-period-heading" className="text-xl font-semibold">
        {t("offline-workspace.ledgerPeriodSummary")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("offline-workspace.savedPostedTotalsFor")}</p>
      {!saved ? (
        <p role="status">{t("offline-workspace.anExactCompleteMonth")}</p>
      ) : (
        <>
          <p>
            {saved.account.name} ({saved.account.code}) · {saved.monthName} {route.year}
          </p>
          <p className="text-sm text-muted-foreground">
            {tNode("offline-workspace.savedAtOneAuthoritative", { cachedAt: formatDateTime(saved.cachedAt) })}
          </p>
          <dl className="grid gap-3 sm:grid-cols-4">
            <div>
              <dt>{t("offline-workspace.opening")}</dt>
              <dd>
                {amount(saved.opening)} {side(saved.opening)}
              </dd>
            </div>
            <div>
              <dt>{t("offline-workspace.debit")}</dt>
              <dd>{amount(saved.debit)}</dd>
            </div>
            <div>
              <dt>{t("offline-workspace.credit")}</dt>
              <dd>{amount(saved.credit)}</dd>
            </div>
            <div>
              <dt>{t("offline-workspace.closing")}</dt>
              <dd>
                {amount(saved.closing)} {side(saved.closing)}
              </dd>
            </div>
          </dl>
        </>
      )}
    </section>
  );
}

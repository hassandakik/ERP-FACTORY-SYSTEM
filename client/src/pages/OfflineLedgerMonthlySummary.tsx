import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErpListTable } from "@/erp-core/ErpListTable";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { API } from "@/lib/api/endpoints";
import { formatDateTime, formatNumber } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offlineWorkspaceCatalog } from "@/i18n/catalog/offline-workspace";

type Month = { month: number; monthName: string; debit: number; credit: number; closingBalance: number };
type SavedSummary = {
  account: { id: number; code: string; name: string };
  openingBalance: number;
  months: Month[];
  grandTotal: { debit: number; credit: number; closingBalance: number };
  startDate: string;
  endDate: string;
  cachedAt: number;
};

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const amount = (value: number) => formatNumber(Math.abs(value), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const side = (value: number) => (value === 0 ? "—" : value > 0 ? "Cr" : "Dr");

export function parseOfflineLedgerMonthlyRoute(path: string, search = ""): number | null {
  if (search) return null;
  const match = /^\/ledger-monthly\/(\d+)$/.exec(path);
  if (!match) return null;
  const accountId = Number(match[1]);
  return Number.isSafeInteger(accountId) && accountId > 0 ? accountId : null;
}

function parseAnnualDates(read: SavedStockQueryRead, accountId: number) {
  const url = new URL(read.label, "https://offline.invalid");
  if (!validAnnualSummaryUrl(url, accountId)) return null;
  const startDate = url.searchParams.get("startDate") ?? "";
  const endDate = url.searchParams.get("endDate") ?? "";
  if (!datePattern.test(startDate) || !datePattern.test(endDate)) return null;
  const year = Number(startDate.slice(0, 4));
  if (year < 2000 || year > 2100 || startDate !== `${year}-01-01` || endDate !== `${year}-12-31`) return null;

  return { startDate, endDate };
}

function parseSaved(read: SavedStockQueryRead, accountId: number, now: number): SavedSummary | null {
  if (!isCurrentRead(read, accountId, now)) return null;
  try {
    const dates = parseAnnualDates(read, accountId);
    if (!dates) return null;
    const { startDate, endDate } = dates;
    const value = JSON.parse(read.body) as Record<string, unknown>;
    const account = value.account as Record<string, unknown> | null;
    const totals = value.grandTotal as Record<string, unknown> | null;
    const dateRange = value.dateRange as Record<string, unknown> | null;
    if (
      !account ||
      !totals ||
      !dateRange ||
      account.id !== accountId ||
      typeof account.code !== "string" ||
      typeof account.name !== "string" ||
      dateRange.startDate !== startDate ||
      dateRange.endDate !== endDate ||
      !finite(value.openingBalance) ||
      !finite(totals.debit) ||
      !finite(totals.credit) ||
      !finite(totals.closingBalance) ||
      !Array.isArray(value.months) ||
      value.months.length !== 12
    )
      return null;
    const months = value.months as Array<Record<string, unknown>>;
    if (
      !months.every(
        (row, index) =>
          row.month === index + 1 &&
          typeof row.monthName === "string" &&
          finite(row.debit) &&
          finite(row.credit) &&
          finite(row.closingBalance)
      )
    )
      return null;
    return {
      account: account as SavedSummary["account"],
      openingBalance: value.openingBalance,
      months: months as Month[],
      grandTotal: totals as SavedSummary["grandTotal"],
      startDate,
      endDate,
      cachedAt: read.cachedAt,
    };
  } catch {
    return null;
  }
}

/** The saved months and grand total for one ledger account. */
function MonthlyTable({ companyId, saved }: { companyId: number; saved: SavedSummary }) {
  const { t } = useModuleTranslation(offlineWorkspaceCatalog);
  return (
    <ErpListTable
      companyId={companyId}
      pageKey="offline-ledger-monthly-summary"
      scrollLabel={t("offline-workspace.savedMonthlyLedgerSummary")}
    >
      <TableHeader>
        <TableRow>
          <TableHead>{t("offline-workspace.month")}</TableHead>
          <TableHead>{t("offline-workspace.debit")}</TableHead>
          <TableHead>{t("offline-workspace.credit")}</TableHead>
          <TableHead>{t("offline-workspace.closing")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {saved.months.map((row) => (
          <TableRow key={row.month}>
            <TableCell>{row.monthName}</TableCell>
            <TableCell>{amount(row.debit)}</TableCell>
            <TableCell>{amount(row.credit)}</TableCell>
            <TableCell>
              {amount(row.closingBalance)} {side(row.closingBalance)}
            </TableCell>
          </TableRow>
        ))}
        <TableRow>
          <TableCell>{t("offline-workspace.grandTotal")}</TableCell>
          <TableCell>{amount(saved.grandTotal.debit)}</TableCell>
          <TableCell>{amount(saved.grandTotal.credit)}</TableCell>
          <TableCell>
            {amount(saved.grandTotal.closingBalance)} {side(saved.grandTotal.closingBalance)}
          </TableCell>
        </TableRow>
      </TableBody>
    </ErpListTable>
  );
}

export function OfflineLedgerMonthlySummary({
  companyId,
  reads,
  now,
  accountId,
}: {
  companyId: number;
  reads: readonly SavedStockQueryRead[];
  now: number;
  accountId: number;
}) {
  const { t, tNode } = useModuleTranslation(offlineWorkspaceCatalog);
  const saved = reads
    .map((read) => parseSaved(read, accountId, now))
    .filter((read) => read !== null)
    .sort((a, b) => b.cachedAt - a.cachedAt)[0];
  return (
    <section className="space-y-4 sm:p-4 md:p-6" aria-labelledby="offline-ledger-monthly-heading">
      <h2 id="offline-ledger-monthly-heading" className="text-xl font-semibold">
        {t("offline-workspace.ledgerMonthlySummary")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("offline-workspace.savedPostedLedgerAggregates")}</p>
      {!saved ? (
        <p role="status">{t("offline-workspace.aCompleteFullYear")}</p>
      ) : (
        <>
          <p>
            {tNode("offline-workspace.to", {
              name: saved.account.name,
              code: saved.account.code,
              startDate: saved.startDate,
              endDate: saved.endDate,
            })}
          </p>
          <p className="text-sm text-muted-foreground">
            {tNode("offline-workspace.savedAtThisIs", { cachedAt: formatDateTime(saved.cachedAt) })}
          </p>
          <p>
            {tNode("offline-workspace.openingBalanceClosingBalance", {
              amount: amount(saved.openingBalance),
              side: side(saved.openingBalance),
              amount2: amount(saved.grandTotal.closingBalance),
              side2: side(saved.grandTotal.closingBalance),
            })}
          </p>
          <MonthlyTable companyId={companyId} saved={saved} />
        </>
      )}
    </section>
  );
}

function isCurrentRead(read: SavedStockQueryRead, accountId: number, now: number) {
  if (
    read.page !== `/ledger-monthly/${accountId}` ||
    read.expiresAt <= now ||
    read.cachedAt > now ||
    !Array.isArray(read.variants) ||
    read.variants.length
  )
    return false;
  return true;
}

function validAnnualSummaryUrl(url: URL, accountId: number) {
  if (
    url.origin !== "https://offline.invalid" ||
    url.pathname !== `${API.reports.ledgerMonthlySummary.path}/${accountId}` ||
    url.hash
  )
    return false;
  if ([...url.searchParams.keys()].some((key) => !["startDate", "endDate"].includes(key))) return false;
  if (url.searchParams.getAll("startDate").length !== 1 || url.searchParams.getAll("endDate").length !== 1)
    return false;
  return true;
}

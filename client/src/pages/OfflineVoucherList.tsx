import { isCurrentDefaultRead } from "@/lib/offline/offlineSnapshotFields";
import { ErpListTable } from "@/erp-core/ErpListTable";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { API } from "@/lib/api/endpoints";
import { formatDateTime } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { savedReportCatalog } from "@/i18n/catalog/saved-report";
import { offlineWorkspaceCatalog } from "@/i18n/catalog/offline-workspace";

type Voucher = {
  id: number;
  voucherNumber: string;
  voucherType: string;
  voucherDate: string;
  optional: boolean;
  totalAmount: string | number;
  currency: string | null;
  locationName: string | null;
  createdAt: string;
};

function parse(read: SavedStockQueryRead, now: number) {
  if (read.page !== "/vouchers" || !isCurrentDefaultRead(read, now)) return null;
  const url = new URL(read.label, "https://offline.invalid");
  if (
    url.pathname !== API.offlineReports.voucherHistory.path ||
    [...url.searchParams.keys()].some((key) => !["startDate", "endDate"].includes(key))
  )
    return null;
  try {
    const body = JSON.parse(read.body) as Record<string, unknown>;
    const scope = body.scope as Record<string, unknown> | undefined;
    const rows = body.rows as unknown;
    if (
      body.basisVersion !== "offline-voucher-history-v1" ||
      body.complete !== true ||
      !scope ||
      scope.startDate !== url.searchParams.get("startDate") ||
      scope.endDate !== url.searchParams.get("endDate") ||
      !Array.isArray(rows) ||
      rows.length > 5_000 ||
      !rows.every((value) => {
        if (!value || typeof value !== "object" || Array.isArray(value)) return false;
        const row = value as Record<string, unknown>;
        return (
          Number.isSafeInteger(row.id) &&
          Number(row.id) > 0 &&
          typeof row.voucherNumber === "string" &&
          typeof row.voucherType === "string" &&
          typeof row.voucherDate === "string" &&
          typeof row.optional === "boolean" &&
          ["string", "number"].includes(typeof row.totalAmount) &&
          (row.currency === null || typeof row.currency === "string") &&
          (row.locationName === null || typeof row.locationName === "string") &&
          typeof row.createdAt === "string"
        );
      })
    )
      return null;
    return { rows: rows as Voucher[], scope: `${scope.startDate} to ${scope.endDate}`, cachedAt: read.cachedAt };
  } catch {
    return null;
  }
}

export function OfflineVoucherList({ reads, now }: { reads: readonly SavedStockQueryRead[]; now: number }) {
  const { t: mt } = useModuleTranslation(offlineWorkspaceCatalog);
  const { t, tNode } = useModuleTranslation(savedReportCatalog);

  const saved = reads
    .map((read) => parse(read, now))
    .filter((value): value is NonNullable<ReturnType<typeof parse>> => value !== null)
    .sort((a, b) => b.cachedAt - a.cachedAt)[0];
  return (
    <section className="space-y-4" aria-labelledby="offline-voucher-list-heading">
      <h2 id="offline-voucher-list-heading" className="text-xl font-semibold">
        {t("saved.vouchers.savedVouchers")}
      </h2>
      <p>{t("saved.vouchers.voucherScope")}</p>
      {!saved ? (
        <p role="status">{t("saved.vouchers.unavailable")}</p>
      ) : (
        <>
          <p>
            {tNode("saved.vouchers.exactSavedScopeCaptured", {
              scope: saved.scope,
              cachedAt: formatDateTime(saved.cachedAt),
            })}
          </p>
          <ErpListTable
            pageKey="offline-voucher-list"
            scrollLabel={mt("offline-workspace.savedVouchers")}
            mobileLayout="cards"
          >
            <TableHeader>
              <TableRow>
                <TableHead>{t("saved.vouchers.number")}</TableHead>
                <TableHead>{t("saved.vouchers.date")}</TableHead>
                <TableHead>{t("saved.vouchers.type")}</TableHead>
                <TableHead>{t("saved.vouchers.location")}</TableHead>
                <TableHead>{t("saved.vouchers.amount")}</TableHead>
                <TableHead>{t("saved.vouchers.status")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {saved.rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>{row.voucherNumber}</TableCell>
                  <TableCell>{row.voucherDate}</TableCell>
                  <TableCell>{row.voucherType}</TableCell>
                  <TableCell>{row.locationName || "—"}</TableCell>
                  <TableCell>
                    {row.totalAmount} {row.currency}
                  </TableCell>
                  <TableCell>
                    {row.optional ? mt("offline-workspace.optional") : mt("offline-workspace.posted")}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </ErpListTable>
        </>
      )}
    </section>
  );
}

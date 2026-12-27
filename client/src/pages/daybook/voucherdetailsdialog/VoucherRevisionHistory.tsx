/**
 * Stock-transfer revision history block of the voucher details dialog.
 *
 * Split out of VoucherDetailsDialog.tsx unchanged: same loading/error/empty
 * states, same retry affordance, same zero-delta filtering and the same
 * merged POS-adjustment badge.
 */
import { formatDateTime } from "@/lib/format";
import type { DataTableColumn } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTable } from "@/components/ui/data-table";

import type { VoucherRevision, VoucherRevisionItem } from "./types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { daybookCatalog, DaybookMessage } from "@/i18n/catalog/daybook";

type VoucherRevisionHistoryRow = { item: VoucherRevisionItem; delta: number };

function deltaClass(delta: number): string {
  if (delta > 0) return "text-success-soft-foreground";
  if (delta < 0) return "text-destructive-soft-foreground";
  return "text-muted-foreground";
}

const VOUCHER_REVISION_HISTORY_COLUMNS: DataTableColumn<VoucherRevisionHistoryRow>[] = [
  {
    id: "item",
    header: <DaybookMessage k="daybook.item" />,
    className: "py-1.5 text-sm",
    cell: ({ item }) => item.stockItemName,
  },
  {
    id: "was",
    header: <DaybookMessage k="daybook.was" />,
    numeric: true,
    className: "py-1.5 font-mono text-sm text-muted-foreground",
    cell: ({ item }) => parseFloat(String(item.originalQuantity ?? 0)),
  },
  {
    id: "now",
    header: <DaybookMessage k="daybook.now" />,
    numeric: true,
    className: "py-1.5 font-mono text-sm font-semibold",
    cell: ({ item }) => parseFloat(String(item.newQuantity ?? 0)),
  },
  {
    id: "change",
    header: <DaybookMessage k="daybook.change" />,
    numeric: true,
    className: ({ delta }) => `py-1.5 font-mono text-sm font-semibold ${deltaClass(delta)}`,
    cell: ({ delta }) => (
      <>
        {delta > 0 ? "+" : ""}
        {delta}
      </>
    ),
  },
];

export function VoucherRevisionHistory({
  voucherRevisions,
  revisionsLoading,
  revisionsError,
  revisionsErrorMessage,
  retryVoucherRevisions,
}: {
  voucherRevisions: VoucherRevision[];
  revisionsLoading: boolean;
  revisionsError: boolean;
  revisionsErrorMessage?: string;
  retryVoucherRevisions: () => void;
}) {
  const { t } = useModuleTranslation(daybookCatalog);
  return (
    <div className="space-y-4" data-testid="stock-transfer-revision-history">
      <h3 className="font-semibold text-lg">{t("daybook.revisionHistory")}</h3>
      {revisionsLoading ? (
        <div className="space-y-2" role="status" aria-live="polite">
          <p className="text-sm text-muted-foreground">{t("daybook.loadingRevision")}</p>
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : revisionsError ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 space-y-3">
          <p className="text-sm font-medium">{t("daybook.couldNotLoadRevision")}</p>
          {revisionsErrorMessage && <p className="text-xs text-muted-foreground">{revisionsErrorMessage}</p>}
          <Button type="button" variant="outline" size="sm" onClick={retryVoucherRevisions}>
            {t("daybook.retry")}
          </Button>
        </div>
      ) : voucherRevisions.length === 0 ? (
        <div className="rounded-lg border border-dashed p-6 text-center">
          <p className="text-sm text-muted-foreground">{t("daybook.noRevisionsRecorded")}</p>
        </div>
      ) : (
        <RevSection voucherRevisions={voucherRevisions} />
      )}
    </div>
  );
}

function RevSection({ voucherRevisions }: { voucherRevisions: VoucherRevision[] }) {
  const { t, tNode } = useModuleTranslation(daybookCatalog);
  return (
    <div className="space-y-3">
      {voucherRevisions.map((rev) => (
        <div key={rev.id} className="border rounded-md p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium">
                {tNode("daybook.rev", { revisionNumber: rev.revisionNumber })}
              </span>
              {rev.optional && (
                <Badge variant="outline" className="text-xs">
                  {tNode("daybook.posAdjustment", {
                    value:
                      (rev._mergedCount ?? 0) > 1
                        ? ` ${t("daybook.submissions", { _mergedCount: String(rev._mergedCount) })}`
                        : "",
                  })}
                </Badge>
              )}
            </div>
            <span className="text-xs text-muted-foreground">{rev.createdAt ? formatDateTime(rev.createdAt) : ""}</span>
          </div>
          {rev.note && <p className="text-sm text-muted-foreground">{rev.note}</p>}
          {rev.items && rev.items.length > 0 && (
            <DataTable
              columns={VOUCHER_REVISION_HISTORY_COLUMNS}
              rows={rev.items
                .filter((item: VoucherRevisionItem) => parseFloat(String(item.delta ?? "0")) !== 0)
                .map((item: VoucherRevisionItem) => {
                  const delta = parseFloat(String(item.delta ?? "0"));
                  return { item, delta };
                })}
              rowKey={(_item, idx) => idx}
            />
          )}
        </div>
      ))}
    </div>
  );
}

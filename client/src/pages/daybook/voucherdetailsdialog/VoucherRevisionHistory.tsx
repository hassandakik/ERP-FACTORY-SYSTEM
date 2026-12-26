/**
 * Stock-transfer revision history block of the voucher details dialog.
 *
 * Split out of VoucherDetailsDialog.tsx unchanged: same loading/error/empty
 * states, same retry affordance, same zero-delta filtering and the same
 * merged POS-adjustment badge.
 */
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { VoucherRevision, VoucherRevisionItem } from "./types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { daybookCatalog } from "@/i18n/catalog/daybook";

function deltaClass(delta: number): string {
  if (delta > 0) return "text-success-soft-foreground";
  if (delta < 0) return "text-destructive-soft-foreground";
  return "text-muted-foreground";
}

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
            <span className="text-xs text-muted-foreground">
              {rev.createdAt ? new Date(rev.createdAt).toLocaleString() : ""}
            </span>
          </div>
          {rev.note && <p className="text-sm text-muted-foreground">{rev.note}</p>}
          {rev.items && rev.items.length > 0 && (
            <div className="border rounded-md overflow-hidden">
              <Table mobileLayout="cards">
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs py-2">{t("daybook.item")}</TableHead>
                    <TableHead className="text-end text-xs py-2">{t("daybook.was")}</TableHead>
                    <TableHead className="text-end text-xs py-2">{t("daybook.now")}</TableHead>
                    <TableHead className="text-end text-xs py-2">{t("daybook.change")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rev.items
                    .filter((item: VoucherRevisionItem) => parseFloat(String(item.delta ?? "0")) !== 0)
                    .map((item: VoucherRevisionItem, idx: number) => {
                      const delta = parseFloat(String(item.delta ?? "0"));
                      return (
                        <TableRow key={idx}>
                          <TableCell className="py-1.5 text-sm">{item.stockItemName}</TableCell>
                          <TableCell className="py-1.5 text-end font-mono text-sm text-muted-foreground">
                            {parseFloat(String(item.originalQuantity ?? 0))}
                          </TableCell>
                          <TableCell className="py-1.5 text-end font-mono text-sm font-semibold">
                            {parseFloat(String(item.newQuantity ?? 0))}
                          </TableCell>
                          <TableCell className={`py-1.5 text-end font-mono text-sm font-semibold ${deltaClass(delta)}`}>
                            {delta > 0 ? "+" : ""}
                            {delta}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

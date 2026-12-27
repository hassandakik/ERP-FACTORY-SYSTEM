import { formatDate } from "@/lib/format";
/**
 * ViewTransferDialog — extracted sub-component.
 *
 * Extracted from PosTransferOrders.tsx during the Phase 4 god-file split.
 */
import { throwIfResNotOk } from "@/lib/queryClientGetQueryFn";
import type { DataTableColumn } from "@/components/ui/data-table";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Clock, Lock, XCircle } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTable } from "@/components/ui/data-table";

import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

import type { TransferDetail } from "../types";
import { fmtQty, formatDateTime } from "../utils";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import type { TransferDetailItem } from "../types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog, posText } from "@/i18n/catalog/pos";

const detailItemColumns = defineLoadedTableColumns(
  ["item", "quantity"] as const,
  {
    get item() {
      return posText("pos.item2");
    },
    get quantity() {
      return posText("pos.qty");
    },
  },
  { item: "text", quantity: "number" },
  {
    item: (row: TransferDetailItem) => row.stockItemName,
    quantity: (row: TransferDetailItem) => row.quantity,
  }
);

type RevisionStatus = "pending" | "approved" | "rejected" | "cancelled" | "superseded";

function revisionStatus(revision: { status?: RevisionStatus; optional: boolean }): RevisionStatus {
  return revision.status ?? (revision.optional ? "pending" : "approved");
}

function RevisionStatusBadge({ status }: { status: RevisionStatus }) {
  const { t } = useModuleTranslation(posCatalog);

  if (status === "approved") {
    return (
      <Badge variant="default" className="text-xs">
        <CheckCircle2 className="h-3 w-3 me-1" /> {t("pos.viewTransferDialog.approved")}
      </Badge>
    );
  }
  if (status === "pending")
    return (
      <Badge variant="outline" className="text-xs">
        {t("pos.viewTransferDialog.pendingAdminReview")}
      </Badge>
    );
  if (status === "rejected" || status === "cancelled") {
    return (
      <Badge variant="destructive" className="text-xs">
        <XCircle className="h-3 w-3 me-1" /> {status === "rejected" ? t("pos.rejected") : t("pos.cancelled")}
      </Badge>
    );
  }
  return (
    <Badge variant="secondary" className="text-xs">
      <AlertTriangle className="h-3 w-3 me-1" /> {t("pos.viewTransferDialog.superseded")}
    </Badge>
  );
}

const NUMBER_COLUMN: DataTableColumn<TransferDetailItem> = {
  id: "number",
  header: "#",
  headerClassName: "w-8",
  className: "text-xs text-muted-foreground py-2",
  cell: (_item, idx) => idx + 1,
};

export // ─── View-only dialog ─────────────────────────────────────────────────────────
function ViewTransferDialog({
  voucherId,
  open,
  onClose,
}: {
  voucherId: number | null;
  open: boolean;
  onClose: () => void;
}) {
  const { t, tNode } = useModuleTranslation(posCatalog);

  const { data: detail, isLoading } = useQuery<TransferDetail>({
    queryKey: ["/api/pos-transfer-detail", voucherId],
    queryFn: async () => {
      const res = await fetch(`/api/pos-transfer-detail?voucherId=${voucherId}`, { credentials: "include" });
      await throwIfResNotOk(res);
      return res.json();
    },
    enabled: !!voucherId && open,
  });
  const detailHeaders = useLoadedTableColumnMenus(
    detail?.items ?? [],
    detailItemColumns,
    `pos-transfer-detail:${voucherId ?? "none"}`,
    "pos-transfer-detail-items"
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {detail?.voucherNumber ?? t("pos.transferOrder")}
            {detail?.inventoryApplied && (
              <Badge variant="secondary" className="gap-1 text-xs font-normal">
                <Lock className="h-3 w-3" />
                {t("pos.viewTransferDialog.applied")}
              </Badge>
            )}
          </DialogTitle>
          <DialogDescription>
            {detail
              ? `${formatDate(detail.voucherDate)} · ${detail.sourceLocationName} → ${detail.destinationLocationName}`
              : t("pos.loading")}
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="space-y-2 py-2">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-48 w-full" />
          </div>
        ) : detail ? (
          <div className="space-y-4">
            <div className="border rounded-md overflow-hidden">
              {detailHeaders.active && (
                <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2 text-xs text-muted-foreground">
                  <span>
                    {tNode("pos.viewTransferDialog.showingOfItemsTransferTotalRemains", {
                      count: detailHeaders.filteredRows.length,
                      count2: detail.items.length,
                    })}
                  </span>
                  <button type="button" className="underline" onClick={detailHeaders.clear}>
                    {t("pos.viewTransferDialog.clearColumnFilters")}
                  </button>
                </div>
              )}
              <div
                className="flex flex-wrap gap-1 border-b px-3 py-2 sm:hidden"
                aria-label={t("pos.viewTransferDialog.transferItemFilters")}
              >
                {detailItemColumns.fields.map((field) => detailHeaders.render(field, "mobile"))}
              </div>
              <DataTable
                footerWhenEmpty
                columns={[
                  NUMBER_COLUMN,
                  {
                    id: "posViewtransferdialogItem",
                    header: (
                      <>
                        <span className="sm:hidden">{t("pos.viewTransferDialog.item")}</span>
                        <span className="hidden sm:inline">{detailHeaders.render("item", "desktop")}</span>
                      </>
                    ),
                    className: "text-sm font-medium py-2",
                    cell: (item) => item.stockItemName,
                    footer: t("pos.viewTransferDialog.total"),
                    footerClassName: "text-xs py-2",
                  },
                  {
                    id: "posViewtransferdialogQty",
                    header: (
                      <>
                        <span className="sm:hidden">{t("pos.viewTransferDialog.qty")}</span>
                        <span className="hidden sm:inline">{detailHeaders.render("quantity", "desktop")}</span>
                      </>
                    ),
                    numeric: true,
                    className: "font-mono text-sm py-2",
                    cell: (item) => fmtQty(item.quantity),
                    footer: fmtQty(detail.items.reduce((s, i) => s + parseFloat(i.quantity), 0)),
                    footerClassName: "font-mono text-sm py-2",
                  },
                ]}
                rows={detailHeaders.filteredRows}
                rowKey={(item) => item.id}
                emptyMessage={t("pos.viewTransferDialog.noTransferItemsMatchTheseColumn")}
                mobileLayout="scroll"
              />
            </div>

            {(detail.revisions?.length ?? 0) > 0 && (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    {t("pos.viewTransferDialog.revisionHistory")}
                  </span>
                </div>
                {detail.revisions.map((rev) => {
                  const revLocName = rev.sourceLocationName ?? rev.items[0]?.sourceLocationName ?? null;
                  const status = revisionStatus(rev);
                  return (
                    <Card key={rev.id}>
                      <CardContent className="pt-3 pb-3 space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-semibold">
                              {tNode("pos.viewTransferDialog.revision", { revisionNumber: rev.revisionNumber })}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              · <span className="font-medium text-foreground">{revLocName || t("pos.unknown")}</span>
                              {" → "}
                              <span className="font-medium text-foreground">
                                {rev.destinationLocationName || detail.destinationLocationName}
                              </span>
                            </span>
                            <span className="text-xs text-muted-foreground">{formatDateTime(rev.createdAt)}</span>
                          </div>
                          <RevisionStatusBadge status={status} />
                        </div>
                        {rev.note && <p className="text-xs text-muted-foreground italic">{rev.note}</p>}
                        {rev.rejectionReason && (
                          <p className="text-xs text-destructive">
                            {tNode("pos.viewTransferDialog.reason", { rejectionReason: rev.rejectionReason })}
                          </p>
                        )}
                        <div className="rounded-md border overflow-hidden">
                          <div className="grid grid-cols-[1fr_auto_auto_auto] bg-muted/30 border-b px-3 py-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide gap-x-4">
                            <span>{t("pos.viewTransferDialog.item")}</span>
                            <span className="text-end">{t("pos.viewTransferDialog.was")}</span>
                            <span className="text-end">{t("pos.viewTransferDialog.now")}</span>
                            <span className="text-end">{t("pos.viewTransferDialog.change")}</span>
                          </div>
                          {rev.items
                            .filter((ri) => parseFloat(ri.delta) !== 0)
                            .map((ri, i) => {
                              const delta = parseFloat(ri.delta);
                              return (
                                <div
                                  key={i}
                                  className="grid grid-cols-[1fr_auto_auto_auto] items-center px-3 py-2 text-xs gap-x-2 sm:gap-x-4 bg-card border-b last:border-b-0"
                                >
                                  <span className="font-medium">{ri.stockItemName}</span>
                                  <span className="font-mono text-end text-muted-foreground">
                                    {fmtQty(ri.originalQuantity)}
                                  </span>
                                  <span className="font-mono font-semibold text-end">{fmtQty(ri.newQuantity)}</span>
                                  <span
                                    className={cn(
                                      "font-mono font-semibold text-end",
                                      delta > 0 ? "text-success-soft-foreground" : "text-destructive"
                                    )}
                                  >
                                    {delta > 0 ? "+" : ""}
                                    {fmtQty(ri.delta)}
                                  </span>
                                </div>
                              );
                            })}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <p className="text-sm text-destructive py-4">{t("pos.viewTransferDialog.failedToLoadOrder")}</p>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ─── Main list view ───────────────────────────────────────────────────────────

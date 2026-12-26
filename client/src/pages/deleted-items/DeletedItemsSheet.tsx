// Extracted from ./DeletedItems.tsx
import type { DeletedItem } from "./useDeletedItemsStateModel";
import { Skeleton } from "@/components/ui/skeleton";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { Trash2, RotateCcw, Package } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Separator } from "@/components/ui/separator";
import { typeIcons, typeLabels, useDeletedItemsState } from "./useDeletedItemsState";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { deletedItemsCatalog } from "@/i18n/catalog/deleted-items";

/** Type and name of the opened record. */
function DeletedItemSheetHeader({ detailItem }: { detailItem: DeletedItem | null }) {
  const { tNode, t } = useModuleTranslation(deletedItemsCatalog);
  return (
    <SheetHeader>
      <SheetTitle className="flex items-center gap-2">
        {detailItem &&
          (() => {
            const IconComponent = typeIcons[detailItem.type] || Package;
            return <IconComponent className="h-5 w-5" />;
          })()}
        {tNode("deleted-items.details", { typeLabels: typeLabels[detailItem?.type || ""] || detailItem?.type })}
      </SheetTitle>
      <SheetDescription>{t("deleted-items.viewingDeletedItemInformation")}</SheetDescription>
    </SheetHeader>
  );
}

export function DeletedItemsSheet({
  detailItem,
  entriesLoading,
  formatDisplayDate,
  handlePermanentDelete,
  handleRestore,
  permanentDeleteMutation,
  restoreMutation,
  setDetailItem,
  voucherEntries,
}: Pick<
  ReturnType<typeof useDeletedItemsState>,
  | "detailItem"
  | "entriesLoading"
  | "formatDisplayDate"
  | "handlePermanentDelete"
  | "handleRestore"
  | "permanentDeleteMutation"
  | "restoreMutation"
  | "setDetailItem"
  | "voucherEntries"
>) {
  const { t } = useModuleTranslation(deletedItemsCatalog);
  const formatDisplayUsd = useDisplayUsdFormatter();
  return (
    <Sheet open={!!detailItem} onOpenChange={(open) => !open && setDetailItem(null)}>
      <SheetContent className="w-[95vw] sm:w-[400px] md:w-[540px]">
        <DeletedItemSheetHeader detailItem={detailItem} />
        {detailItem && (
          <div className="mt-6 space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-sm text-muted-foreground">{t("deleted-items.type")}</p>
                <p className="font-medium">{typeLabels[detailItem.type] || detailItem.type}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">ID</p>
                <p className="font-medium font-mono">{detailItem.id}</p>
              </div>
            </div>
            <Separator />
            <div>
              <p className="text-sm text-muted-foreground">{t("deleted-items.code")}</p>
              <p className="font-medium font-mono">{detailItem.code || "-"}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">{t("deleted-items.name")}</p>
              <p className="font-medium">{detailItem.name}</p>
            </div>
            {detailItem.accountType && (
              <div>
                <p className="text-sm text-muted-foreground">{t("deleted-items.accountType")}</p>
                <p className="font-medium">{detailItem.accountType}</p>
              </div>
            )}
            {detailItem.voucherType && (
              <div>
                <p className="text-sm text-muted-foreground">{t("deleted-items.voucherType")}</p>
                <p className="font-medium">{detailItem.voucherType}</p>
              </div>
            )}
            {detailItem.amount !== undefined && (
              <div>
                <p className="text-sm text-muted-foreground">{t("deleted-items.amount")}</p>
                <p className="font-medium">{formatDisplayUsd(detailItem.amount ?? 0, 0, 3)}</p>
              </div>
            )}
            {detailItem.date && (
              <div>
                <p className="text-sm text-muted-foreground">{t("deleted-items.date")}</p>
                <p className="font-medium">{formatDisplayDate(detailItem.date)}</p>
              </div>
            )}
            {detailItem.locationName && (
              <div>
                <p className="text-sm text-muted-foreground">{t("deleted-items.location")}</p>
                <p className="font-medium">{detailItem.locationName}</p>
              </div>
            )}
            {detailItem.type === "voucher" && (
              <DeletedVoucherEntries entriesLoading={entriesLoading} voucherEntries={voucherEntries} />
            )}
            <Separator />
            <div>
              <p className="text-sm text-muted-foreground">{t("deleted-items.deletedAt")}</p>
              <p className="font-medium">
                {detailItem.deletedAt
                  ? `${formatDisplayDate(detailItem.deletedAt)} ${format(new Date(detailItem.deletedAt), "h:mm a")}`
                  : "-"}
              </p>
            </div>
            <div className="flex gap-2 pt-4">
              {detailItem.type !== "orphanedPosSale" && (
                <Button
                  variant="outline"
                  onClick={() => {
                    handleRestore(detailItem);
                    setDetailItem(null);
                  }}
                  disabled={restoreMutation.isPending}
                  data-testid="button-restore-detail"
                >
                  <RotateCcw className="h-4 w-4 me-2" />
                  {t("deleted-items.restore")}
                </Button>
              )}
              <Button
                variant="destructive"
                onClick={() => {
                  handlePermanentDelete(detailItem);
                  setDetailItem(null);
                }}
                disabled={permanentDeleteMutation.isPending}
                data-testid="button-delete-detail"
              >
                <Trash2 className="h-4 w-4 me-2" />
                {t("deleted-items.deleteForever")}
              </Button>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** Total debit and credit of the voucher. */
function VoucherEntriesTotal({
  formatDisplayUsd,
  voucherEntries,
}: {
  formatDisplayUsd: (
    amount: number | string | null | undefined,
    minimumFractionDigits?: number,
    maximumFractionDigits?: number
  ) => string;
  voucherEntries: {
    id?: number;
    accountName?: string;
    description?: string;
    debitAmount?: string;
    creditAmount?: string;
  }[];
}) {
  const { t } = useModuleTranslation(deletedItemsCatalog);
  return (
    <tfoot className="sticky bottom-0 z-20 bg-background">
      <tr className="bg-muted/50 font-semibold">
        <td className="px-3 py-2 text-xs">{t("deleted-items.total")}</td>
        <td className="px-3 py-2 text-end font-mono text-xs">
          {formatDisplayUsd(
            voucherEntries.reduce((s: number, e) => s + parseFloat(e.debitAmount || "0"), 0),
            2
          )}
        </td>
        <td className="px-3 py-2 text-end font-mono text-xs">
          {formatDisplayUsd(
            voucherEntries.reduce((s: number, e) => s + parseFloat(e.creditAmount || "0"), 0),
            2
          )}
        </td>
      </tr>
    </tfoot>
  );
}

function DeletedVoucherEntries({
  entriesLoading,
  voucherEntries,
}: Pick<ReturnType<typeof useDeletedItemsState>, "entriesLoading" | "voucherEntries">) {
  const { t } = useModuleTranslation(deletedItemsCatalog);
  const formatDisplayUsd = useDisplayUsdFormatter();
  return (
    <>
      <Separator />
      <div>
        <p className="text-sm font-medium mb-2">{t("deleted-items.journalEntries")}</p>
        {entriesLoading ? (
          <div className="space-y-2">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : voucherEntries.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("deleted-items.noEntriesFound")}</p>
        ) : (
          <div className="rounded-md border overflow-hidden">
            <MobileCardsTable className="w-full text-sm">
              <thead className="sticky top-0 z-30 bg-muted">
                <tr className="border-b bg-muted/40">
                  <th className="text-start px-3 py-2 text-xs font-medium text-muted-foreground">
                    {t("deleted-items.account")}
                  </th>
                  <th className="text-end px-3 py-2 text-xs font-medium text-muted-foreground">
                    {t("deleted-items.debit")}
                  </th>
                  <th className="text-end px-3 py-2 text-xs font-medium text-muted-foreground">
                    {t("deleted-items.credit")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {voucherEntries.map((entry, i: number) => (
                  <tr key={entry.id ?? i} className="border-b last:border-0">
                    <td className="px-3 py-2">
                      <p className="font-medium text-xs">{entry.accountName || "—"}</p>
                      {entry.description && <p className="text-xs text-muted-foreground mt-0.5">{entry.description}</p>}
                    </td>
                    <td className="px-3 py-2 text-end font-mono text-xs">
                      {parseFloat(entry.debitAmount || "0") > 0
                        ? formatDisplayUsd(parseFloat(entry.debitAmount || "0"), 2)
                        : "—"}
                    </td>
                    <td className="px-3 py-2 text-end font-mono text-xs">
                      {parseFloat(entry.creditAmount || "0") > 0
                        ? formatDisplayUsd(parseFloat(entry.creditAmount || "0"), 2)
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
              <VoucherEntriesTotal formatDisplayUsd={formatDisplayUsd} voucherEntries={voucherEntries} />
            </MobileCardsTable>
          </div>
        )}
      </div>
    </>
  );
}

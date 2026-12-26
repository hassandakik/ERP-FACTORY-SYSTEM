// Extracted from ./JournalVoucherList.tsx
import { Fragment } from "react";
import { Eye, EyeOff, Pencil } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { companyColor, fmtDate, formatAmount } from "../utils";
import { VoucherTypeBadge } from "./VoucherTypeBadge";
import type { JournalVoucher } from "../types";
import type { TransactionJournalModel } from "../useTransactionJournalModel";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { transactionJournalCatalog, transactionJournalText } from "@/i18n/catalog/transaction-journal";

// The API sorts before pagination. These headers make each contiguous company
// and voucher-type run easy to scan without changing row actions or totals.
export function voucherGroupLabel(type: string): string {
  const normalized = type.trim().toLowerCase().replace(/\s+/g, "");
  if (normalized === "stocktransfer") return "Stock Transfer";
  if (normalized === "sale" || normalized === "sales") return "Sales";
  return type.trim() || "Other";
}

export function typeGroupKey(type: string): string {
  return voucherGroupLabel(type).toLowerCase().replace(/\s+/g, "-");
}

export function groupBreaks(vouchers: JournalVoucher[], index: number) {
  const current = vouchers[index];
  const previous = vouchers[index - 1];
  const newCompany = !previous || previous.companyId !== current.companyId;
  return {
    newCompany,
    newType: newCompany || typeGroupKey(previous.voucherType) !== typeGroupKey(current.voucherType),
  };
}

export function emptyStateText(model: TransactionJournalModel): string {
  return model.allVouchers.length > 0 && model.hiddenRowIds.size > 0
    ? transactionJournalText("transaction-journal.allRowsOnThis")
    : transactionJournalText("transaction-journal.noTransactionsFoundFor");
}

export function RowActions({
  voucher,
  model,
  suffix,
}: {
  voucher: JournalVoucher;
  model: TransactionJournalModel;
  suffix: string;
}) {
  const { t } = useModuleTranslation(transactionJournalCatalog);
  const isHidden = model.hiddenRowIds.has(voucher.id);
  if (voucher.entryType === "offload") {
    return (
      <>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 rounded-lg text-muted-foreground hover:bg-violet-100 hover:text-violet-700 dark:hover:bg-violet-400/15 dark:hover:text-violet-200"
          onClick={voidAsync(() => model.openInCompany(voucher.companyId, `/offloads/${voucher.offloadId}`))}
          data-testid={`button-view-offload${suffix}-${voucher.offloadId}`}
          title={t("transaction-journal.viewOffload")}
        >
          <Eye className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 rounded-lg text-muted-foreground hover:bg-violet-100 hover:text-violet-700 dark:hover:bg-violet-400/15 dark:hover:text-violet-200"
          onClick={voidAsync(() => model.openInCompany(voucher.companyId, `/containers/${voucher.containerId}`))}
          data-testid={`button-open-offload-container${suffix}-${voucher.offloadId}`}
          title={t("transaction-journal.openContainer")}
        >
          <Pencil className="h-4 w-4" />
        </Button>
      </>
    );
  }
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8 rounded-lg text-muted-foreground hover:bg-violet-100 hover:text-violet-700 dark:hover:bg-violet-400/15 dark:hover:text-violet-200"
        onClick={() => model.openDetail(voucher)}
        data-testid={`button-preview-voucher${suffix}-${voucher.id}`}
        title={t("transaction-journal.viewDetail")}
        aria-label={t("transaction-journal.viewDetail")}
      >
        <Eye className="h-4 w-4" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8 rounded-lg text-muted-foreground hover:bg-violet-100 hover:text-violet-700 dark:hover:bg-violet-400/15 dark:hover:text-violet-200"
        onClick={() => model.toggleHideRow(voucher.id)}
        data-testid={`button-hide-voucher${suffix}-${voucher.id}`}
        title={isHidden ? t("transaction-journal.unhideRow") : t("transaction-journal.hideRow")}
      >
        <EyeOff className="h-4 w-4 text-muted-foreground" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8 rounded-lg text-muted-foreground hover:bg-violet-100 hover:text-violet-700 dark:hover:bg-violet-400/15 dark:hover:text-violet-200"
        onClick={() => model.openVoucherInDaybook(voucher)}
        data-testid={`button-edit-voucher${suffix}-${voucher.id}`}
        title={t("transaction-journal.openInDaybook")}
      >
        <Pencil className="h-4 w-4" />
      </Button>
    </>
  );
}

export function MobileCards({ model }: { model: TransactionJournalModel }) {
  const { t } = useModuleTranslation(transactionJournalCatalog);
  const { hideAmounts, isLoading, visibleVouchers } = model;
  return (
    <div className="md:hidden">
      {isLoading ? (
        <VoucherListSkeleton />
      ) : visibleVouchers.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground text-sm px-4">{emptyStateText(model)}</div>
      ) : (
        <div className="divide-y">
          {visibleVouchers.map((v, index) => {
            const isHidden = model.hiddenRowIds.has(v.id);
            const { newCompany, newType } = groupBreaks(visibleVouchers, index);
            return (
              <Fragment key={`${v.entryType || "voucher"}-${v.id}`}>
                {newCompany && (
                  <div
                    className="border-t border-violet-200 bg-violet-100/80 px-3 py-2 dark:border-violet-400/20 dark:bg-violet-500/15"
                    data-testid={`card-company-group-${v.companyId}`}
                  >
                    <span
                      className={`inline-block text-xs font-semibold px-2 py-0.5 rounded-sm ${companyColor(v.companyId)}`}
                    >
                      {v.companyName}
                    </span>
                  </div>
                )}
                {newType && (
                  <div
                    className="bg-muted px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide text-muted-foreground dark:bg-white/[0.035]"
                    data-testid={`card-type-group-${v.companyId}-${typeGroupKey(v.voucherType)}`}
                  >
                    {voucherGroupLabel(v.voucherType)}
                  </div>
                )}
                <div
                  className={`px-3 py-3 transition-colors hover:bg-violet-50/60 dark:hover:bg-violet-400/[0.08] ${isHidden && model.showHidden ? "opacity-50" : ""}`}
                  data-testid={`card-voucher-${v.id}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap mb-1">
                        <VoucherTypeBadge
                          type={v.voucherType}
                          label={v.isImportedPo ? t("transaction-journal.importPo") : undefined}
                        />
                        {v.optional && (
                          <Badge variant="outline" className="text-xs">
                            {t("transaction-journal.optional")}
                          </Badge>
                        )}
                        {v.deletedAt && (
                          <Badge variant="destructive" className="text-xs">
                            {t("transaction-journal.deleted")}
                          </Badge>
                        )}
                        <span
                          className={`inline-block text-xs font-medium px-2 py-0.5 rounded-sm ${companyColor(v.companyId)}`}
                        >
                          {v.companyName}
                        </span>
                      </div>
                      <div className="text-xs text-muted-foreground truncate">
                        {v.description || v.narration || "—"}
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5">{fmtDate(v.voucherDate)}</div>
                    </div>
                    <div className="text-end shrink-0">
                      {!hideAmounts && (
                        <div className="font-mono text-sm font-medium">
                          <span className="text-xs text-muted-foreground me-0.5">{v.currency}</span>
                          {formatAmount(v.totalAmount)}
                        </div>
                      )}
                      <div className="flex items-center justify-end gap-0.5 mt-1">
                        <RowActions voucher={v} model={model} suffix="-mobile" />
                      </div>
                    </div>
                  </div>
                </div>
              </Fragment>
            );
          })}
        </div>
      )}
    </div>
  );
}

function VoucherListSkeleton() {
  return (
    <div className="space-y-2 p-3">
      {Array.from({ length: 6 }).map((_, i) => (
        <Skeleton key={i} className="h-20 w-full rounded-xl" />
      ))}
    </div>
  );
}

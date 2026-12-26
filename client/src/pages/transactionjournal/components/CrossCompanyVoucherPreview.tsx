import { useState } from "react";
import type { VoucherNoteItem } from "@shared/voucherNoteItems";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { companyDataKey } from "@/lib/frontendDataArchitecture";
import { VoucherDetailsDialog } from "../../daybook/VoucherDetailsDialog";
import type { DaybookVoucherTarget } from "../../daybook/DaybookVoucherPreview";
import type { DaybookPurchaseOrderData, TransferDetailData, ViewVoucherEntry, Voucher } from "../../daybook/types";
import type { VoucherRevision } from "../../daybook/voucherdetailsdialog/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { transactionJournalCatalog } from "@/i18n/catalog/transaction-journal";

interface Snapshot {
  voucher: Voucher & { companyId: number };
  entries: ViewVoucherEntry[];
  noteItems?: VoucherNoteItem[];
  purchaseOrder: DaybookPurchaseOrderData | null;
  transferData: TransferDetailData | null;
  revisions: VoucherRevision[];
  revisionsError: boolean;
  entryBalances: Record<number, string>;
  cashAccountBalance: string;
  poSupplierBalance: string | null;
}

/** Viewing is always local to All Daybook, even when the records are owned by
 * another authorized company. Only the separately labeled action navigates. */
export function CrossCompanyVoucherPreview({
  target,
  activeCompanyId,
  onClose,
  onOpenOwnerDaybook,
}: {
  target: DaybookVoucherTarget;
  activeCompanyId?: number;
  onClose: () => void;
  onOpenOwnerDaybook: () => void;
}) {
  const { t } = useModuleTranslation(transactionJournalCatalog);
  const { formatAmount, formatHistoricalBaseAmount } = useCurrencyContext();
  const { formatDisplayDate, formatDisplayTime } = useDateFormat();
  const [selectedDialogRow, setSelectedDialogRow] = useState<number | null>(null);
  const [viewProfitFilter, setViewProfitFilter] = useState<"all" | "gain" | "loss" | "even">("all");
  const query = useQuery<Snapshot>({
    queryKey: companyDataKey(
      `/api/global/transactions/${target.id}/detail?daybook=1`,
      activeCompanyId,
      target.companyId
    ),
    staleTime: 0,
    retry: false,
  });
  const snapshot =
    !query.isError && query.data?.voucher?.id === target.id && query.data.voucher.companyId === target.companyId
      ? query.data
      : undefined;
  if (!snapshot)
    return (
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      >
        <DialogContent>
          <VoucherDetailsHeader query={query} />
          {!query.isLoading && <Button onClick={() => void query.refetch()}>{t("transaction-journal.retry")}</Button>}
        </DialogContent>
      </Dialog>
    );

  return (
    <VoucherDetailsDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      selectedVoucher={snapshot.voucher}
      crossCompanyPreview={{ transferData: snapshot.transferData, noteItems: snapshot.noteItems, onOpenOwnerDaybook }}
      viewEntriesLoading={false}
      viewVoucherEntries={snapshot.entries}
      isStockTransferVoucher={["Stock Transfer", "StockTransfer", "Transfer"].includes(snapshot.voucher.voucherType)}
      voucherRevisions={snapshot.revisions}
      revisionsLoading={false}
      revisionsError={snapshot.revisionsError}
      retryVoucherRevisions={() => void query.refetch()}
      formatAmount={formatAmount ?? formatHistoricalBaseAmount}
      formatDisplayDate={formatDisplayDate}
      formatDisplayTime={formatDisplayTime}
      cashAccountBalance={snapshot.cashAccountBalance}
      entryBalances={snapshot.entryBalances}
      purchaseOrderData={snapshot.purchaseOrder}
      poSupplierBalance={snapshot.poSupplierBalance}
      selectedDialogRow={selectedDialogRow}
      setSelectedDialogRow={setSelectedDialogRow}
      viewProfitFilter={viewProfitFilter}
      setViewProfitFilter={setViewProfitFilter}
      user={{ role: "View Only" }}
      canEdit={() => false}
      handleEdit={() => {
        // Read-only cross-company preview: editing is not allowed (canEdit is false).
      }}
      navigate={() => {
        // Read-only cross-company preview: links must not leave the preview.
      }}
    />
  );
}

function VoucherDetailsHeader({ query }: { query: UseQueryResult<Snapshot, Error> }) {
  const { t } = useModuleTranslation(transactionJournalCatalog);
  return (
    <DialogHeader>
      <DialogTitle>{t("transaction-journal.voucherDetails")}</DialogTitle>
      <DialogDescription>
        {query.isLoading ? t("transaction-journal.loadingVoucherDetails") : t("transaction-journal.couldNotLoadThe")}
      </DialogDescription>
    </DialogHeader>
  );
}

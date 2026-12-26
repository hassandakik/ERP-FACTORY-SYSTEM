import { Button } from "@/components/ui/button";
import { FormControl, FormField, FormItem } from "@/components/ui/form";
import { Textarea } from "@/components/ui/textarea";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ChevronDown, FileDown, GitBranch } from "lucide-react";
import { formatNumber } from "@/lib/formatNumber";
import { StockTransferRevisionHistory } from "../StockTransferRevisionHistory";
import { ApproveRevisionDialog } from "./dialogs/ApproveRevisionDialog";
import { TransferExcelImport } from "./dialogs/TransferExcelImport";
import { SaveAsRevisionDialog } from "./dialogs/SaveAsRevisionDialog";
import { VoucherActionBar, VoucherOptionalSwitch } from "../VoucherActionBar";
import type { StockTransferFormModel } from "./useStockTransferFormModel";
import { PosStockTransferImportDialog } from "./PosStockTransferImportDialog";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

export function StockTransferFooterAndDialogs({ model }: { model: StockTransferFormModel }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const {
    handleExportStockTransfer,
    stockTransferMutation,
    voucherIdToEdit,
    stockTransferToEdit,
    importDialogOpen,
    setImportDialogOpen,
    locations,
    isPOS,
    formatAmount,
  } = model;
  const { stockTransferForm, transferEntries, transferTotal } = model.lines;
  const {
    isTransferSavingRevision,
    handleTransferSaveAsRevision,
    approveRevisionMutation,
    approveRevisionTarget,
    setApproveRevisionTarget,
    pendingTransferRevisions,
    stableTransferId,
    transferRevisions,
    transferRevisionsExpanded,
    setTransferRevisionsExpanded,
    transferRevisionDialogOpen,
    setTransferRevisionDialogOpen,
    transferRevisionNote,
    setTransferRevisionNote,
    computeTransferRevisionItems,
    confirmTransferSaveAsRevision,
  } = model.revisions;
  const filledEntries = transferEntries.filter((entry) => entry.stockItemId > 0).length;
  const totalQuantity = Math.floor(transferEntries.reduce((sum, entry) => sum + parseFloat(entry.quantity || "0"), 0));
  const transferSummary = `${t("vouchers.transferSummary", { count: filledEntries, qty: String(totalQuantity) })}${isPOS ? "" : ` · ${formatAmount(transferTotal)}`}`;

  return (
    <>
      <div
        className={
          isPOS
            ? "pos-transfer-footer mt-4 flex flex-wrap items-start gap-2 sm:gap-4"
            : "mt-4 flex flex-wrap items-start gap-2 sm:gap-4"
        }
      >
        <FormField
          control={stockTransferForm.control}
          name="notes"
          render={({ field }) => (
            <FormItem className={isPOS ? "pos-transfer-notes flex-1 max-sm:basis-full" : "flex-1 max-sm:basis-full"}>
              <FormControl>
                <Textarea
                  {...field}
                  placeholder={isPOS ? t("vouchers.addANoteFor") : t("vouchers.notesOptional")}
                  aria-label={t("vouchers.notesOptional")}
                  className={isPOS ? "resize-none h-16 max-sm:h-20" : "resize-none h-9 max-sm:h-20"}
                  data-testid="input-transfer-notes"
                />
              </FormControl>
            </FormItem>
          )}
        />
      </div>

      <VoucherActionBar
        isEditing={!!voucherIdToEdit}
        saving={stockTransferMutation.isPending}
        disabled={filledEntries === 0}
        saveTestId="button-save-transfer-voucher"
        saveClassName={isPOS ? "pos-transfer-save" : undefined}
        data-testid="transfer-actions"
        summary={
          <span className="font-mono text-sm tabular-nums text-muted-foreground" dir="ltr">
            {transferSummary}
          </span>
        }
        phoneSummary={transferSummary}
        optional={
          <FormField
            control={stockTransferForm.control}
            name="optional"
            render={({ field }) => (
              <VoucherOptionalSwitch
                checked={field.value}
                onCheckedChange={field.onChange}
                data-testid="checkbox-transfer-optional"
              />
            )}
          />
        }
        secondary={
          <>
            <ExportTransferMenu
              filledEntries={filledEntries}
              handleExportStockTransfer={handleExportStockTransfer}
              isPOS={isPOS}
            />
            {voucherIdToEdit && stockTransferToEdit?.id && (
              <Button
                type="button"
                variant="outline"
                disabled={isTransferSavingRevision || filledEntries === 0}
                onClick={handleTransferSaveAsRevision}
                data-testid="button-save-transfer-revision"
              >
                <GitBranch className="h-4 w-4 me-1" />
                {t("vouchers.saveAsRevision")}
              </Button>
            )}
          </>
        }
      />

      <ApproveRevisionDialog
        approveRevisionMutation={approveRevisionMutation}
        approveRevisionTarget={approveRevisionTarget}
        setApproveRevisionTarget={setApproveRevisionTarget}
        pendingRevisions={pendingTransferRevisions}
      />

      <StockTransferRevisionHistory
        voucherIdToEdit={voucherIdToEdit}
        stableTransferId={stableTransferId}
        transferRevisions={transferRevisions}
        transferRevisionsExpanded={transferRevisionsExpanded}
        setTransferRevisionsExpanded={setTransferRevisionsExpanded}
        setApproveRevisionTarget={setApproveRevisionTarget}
        formatNumber={formatNumber}
      />

      <SaveAsRevisionDialog
        computeTransferRevisionItems={computeTransferRevisionItems}
        confirmTransferSaveAsRevision={confirmTransferSaveAsRevision}
        isTransferSavingRevision={isTransferSavingRevision}
        setTransferRevisionDialogOpen={setTransferRevisionDialogOpen}
        setTransferRevisionNote={setTransferRevisionNote}
        transferRevisionDialogOpen={transferRevisionDialogOpen}
        transferRevisionNote={transferRevisionNote}
        transferRevisions={transferRevisions}
      />

      {isPOS ? (
        <PosStockTransferImportDialog model={model} />
      ) : (
        <TransferExcelImport
          services={model}
          locations={locations}
          open={importDialogOpen}
          setOpen={setImportDialogOpen}
        />
      )}
    </>
  );
}

function ExportTransferMenu({
  filledEntries,
  handleExportStockTransfer,
  isPOS,
}: {
  filledEntries: number;
  handleExportStockTransfer: StockTransferFormModel["handleExportStockTransfer"];
  isPOS: boolean;
}) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          disabled={filledEntries === 0}
          data-testid="button-export-stock-transfer"
          className={isPOS ? "pos-transfer-export" : undefined}
        >
          <FileDown className="h-4 w-4 me-2" />
          {t("vouchers.export")}
          <ChevronDown className="h-4 w-4 ms-1" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          onClick={voidAsync(() => handleExportStockTransfer(false))}
          data-testid="export-transfer-summary"
        >
          {t("vouchers.summaryExport")}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={voidAsync(() => handleExportStockTransfer(true))}
          data-testid="export-transfer-detailed"
        >
          {t("vouchers.detailedExport")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

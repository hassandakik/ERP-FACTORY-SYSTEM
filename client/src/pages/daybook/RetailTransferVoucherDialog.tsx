import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { type RetailTransferDocument, useRetailTransferVoucher } from "./useRetailTransferVoucher";
import { TransferItemSearch, TransferLineList, TransferSummary } from "./RetailTransferVoucherParts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { daybookCatalog } from "@/i18n/catalog/daybook";
import { type UseMutationResult } from "@tanstack/react-query";

export type { RetailTransferDocument } from "./useRetailTransferVoucher";

export function RetailTransferVoucherDialog({
  companyId,
  transferId,
  initiallyEditing,
  canEdit,
  onClose,
}: {
  companyId: number;
  transferId: number;
  initiallyEditing: boolean;
  canEdit: boolean;
  onClose: () => void;
}) {
  const { t: mt } = useModuleTranslation(daybookCatalog);
  const t = useRetailTransferVoucher({ companyId, transferId, initiallyEditing, canEdit });
  const { data, editing, save } = t;
  const { isLoading, error, refetch } = t.detail;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !save.isPending) onClose();
      }}
    >
      <DialogContent className="w-[95vw] max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? mt("daybook.editStockTransfer") : mt("daybook.stockTransferDetails")}</DialogTitle>
          <DialogDescription>
            {data?.voucherNumber ?? "RETAIL-TRANSFER-" + transferId} · {data?.voucherDate}
          </DialogDescription>
        </DialogHeader>
        {isLoading && <p className="text-sm text-muted-foreground">{mt("daybook.loadingTransfer")}</p>}
        {error && (
          <div className="space-y-2">
            <p role="alert">{error instanceof Error ? error.message : mt("daybook.unableToLoadTransfer")}</p>
            <Button variant="outline" onClick={() => void refetch()}>
              {mt("daybook.retry")}
            </Button>
          </div>
        )}
        {data && (
          <div className="space-y-4">
            <TransferSummary data={data} items={t.items} />
            {editing && !data.canEditItems && (
              <p className="text-sm text-muted-foreground">{mt("daybook.dispatchedTransfersRetainTheir")}</p>
            )}
            <TransferLineList
              items={t.items}
              canChangeItems={t.canChangeItems}
              disabled={save.isPending}
              setLines={t.setLines}
            />
            {t.canChangeItems && <TransferItemSearchContentSection t={t} save={save} />}
            <div>
              <p className="text-sm font-medium mb-1">{mt("daybook.notes")}</p>
              {editing ? (
                <Textarea
                  aria-label={mt("daybook.transferNotes")}
                  value={t.notes}
                  maxLength={2000}
                  onChange={(e) => t.setNotes(e.target.value)}
                  disabled={save.isPending}
                />
              ) : (
                <p className="text-sm text-muted-foreground whitespace-pre-wrap">
                  {data.notes || mt("daybook.noNotes")}
                </p>
              )}
            </div>
            {canEdit && (
              <div className="flex justify-end gap-2">
                {editing ? (
                  <>
                    <Button variant="outline" disabled={save.isPending} onClick={t.resetEdit}>
                      {mt("daybook.cancel")}
                    </Button>
                    <Button
                      disabled={save.isPending || !t.lines.length || t.revision === null}
                      onClick={() => save.mutate()}
                    >
                      {mt("daybook.saveChanges")}
                    </Button>
                  </>
                ) : (
                  <Button onClick={() => t.startEdit(data)}>{mt("daybook.editTransfer")}</Button>
                )}
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function TransferItemSearchContentSection({
  t,
  save,
}: {
  t: ReturnType<typeof useRetailTransferVoucher>;
  save: UseMutationResult<RetailTransferDocument, Error, void, unknown>;
}) {
  return (
    <TransferItemSearch
      search={t.search}
      setSearch={t.setSearch}
      searching={t.searching}
      choices={t.choices}
      lines={t.lines}
      setLines={t.setLines}
      disabled={save.isPending}
    />
  );
}

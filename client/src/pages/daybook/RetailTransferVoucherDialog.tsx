import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useRetailTransferVoucher } from "./useRetailTransferVoucher";
import { TransferItemSearch, TransferLineList, TransferSummary } from "./RetailTransferVoucherParts";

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
          <DialogTitle>{editing ? "Edit stock transfer" : "Stock transfer details"}</DialogTitle>
          <DialogDescription>
            {data?.voucherNumber ?? "RETAIL-TRANSFER-" + transferId} · {data?.voucherDate}
          </DialogDescription>
        </DialogHeader>
        {isLoading && <p className="text-sm text-muted-foreground">Loading transfer…</p>}
        {error && (
          <div className="space-y-2">
            <p role="alert">{error instanceof Error ? error.message : "Unable to load transfer"}</p>
            <Button variant="outline" onClick={() => void refetch()}>
              Retry
            </Button>
          </div>
        )}
        {data && (
          <div className="space-y-4">
            <TransferSummary data={data} items={t.items} />
            {editing && !data.canEditItems && (
              <p className="text-sm text-muted-foreground">
                Dispatched transfers retain their original shipment quantities. Notes can be edited.
              </p>
            )}
            <TransferLineList
              items={t.items}
              canChangeItems={t.canChangeItems}
              disabled={save.isPending}
              setLines={t.setLines}
            />
            {t.canChangeItems && (
              <TransferItemSearch
                search={t.search}
                setSearch={t.setSearch}
                searching={t.searching}
                choices={t.choices}
                lines={t.lines}
                setLines={t.setLines}
                disabled={save.isPending}
              />
            )}
            <div>
              <p className="text-sm font-medium mb-1">Notes</p>
              {editing ? (
                <Textarea
                  aria-label="Transfer notes"
                  value={t.notes}
                  maxLength={2000}
                  onChange={(e) => t.setNotes(e.target.value)}
                  disabled={save.isPending}
                />
              ) : (
                <p className="text-sm text-muted-foreground whitespace-pre-wrap">{data.notes || "No notes"}</p>
              )}
            </div>
            {canEdit && (
              <div className="flex justify-end gap-2">
                {editing ? (
                  <>
                    <Button variant="outline" disabled={save.isPending} onClick={t.resetEdit}>
                      Cancel
                    </Button>
                    <Button
                      disabled={save.isPending || !t.lines.length || t.revision === null}
                      onClick={() => save.mutate()}
                    >
                      Save changes
                    </Button>
                  </>
                ) : (
                  <Button onClick={() => t.startEdit(data)}>Edit transfer</Button>
                )}
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { type RetailTransferDocument, useRetailTransferVoucher } from "./useRetailTransferVoucher";
import { TransferItemSearch, TransferLineList, TransferSummary } from "./RetailTransferVoucherParts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { daybookCatalog } from "@/i18n/catalog/daybook";
import { type UseMutationResult } from "@tanstack/react-query";
import type { ClientErrorLike } from "@/lib/clientError";
import { FormDialog } from "@/components/form-dialog/FormDialog";

export type { RetailTransferDocument } from "./useRetailTransferVoucher";

type TransferState = ReturnType<typeof useRetailTransferVoucher>;

/** Starts an edit, or goes back to the saved transfer. */
function TransferEditActions({ t, data }: { t: TransferState; data: RetailTransferDocument }) {
  const { t: mt } = useModuleTranslation(daybookCatalog);
  return t.editing ? (
    <Button type="button" variant="outline" disabled={t.save.isPending} onClick={t.resetEdit}>
      {mt("daybook.cancel")}
    </Button>
  ) : (
    <Button type="button" onClick={() => t.startEdit(data)}>
      {mt("daybook.editTransfer")}
    </Button>
  );
}

function TransferNotes({ t, data }: { t: TransferState; data: RetailTransferDocument }) {
  const { t: mt } = useModuleTranslation(daybookCatalog);
  const { editing, save } = t;
  return (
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
        <p className="text-sm text-muted-foreground whitespace-pre-wrap">{data.notes || mt("daybook.noNotes")}</p>
      )}
    </div>
  );
}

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
    <FormDialog
      open={true}
      onOpenChange={(open) => {
        if (!open && !save.isPending) onClose();
      }}
      title={editing ? mt("daybook.editStockTransfer") : mt("daybook.stockTransferDetails")}
      description={
        <>
          {data?.voucherNumber ?? "RETAIL-TRANSFER-" + transferId} · {data?.voucherDate}
        </>
      }
      contentClassName="w-[95vw] max-w-3xl max-h-[90vh] overflow-y-auto"
      form={t.form}
      resetValues={() => t.form.getValues()}
      onSubmit={() => save.mutateAsync()}
      submit={{
        label: mt("daybook.saveChanges"),
        disabled: !t.lines.length || t.revision === null,
        hidden: !data || !canEdit || !editing,
      }}
      pending={save.isPending}
      cancel={{ hidden: true }}
      submitKey="none"
      otherErrors="caller"
      extraActions={data && canEdit && <TransferEditActions t={t} data={data} />}
    >
      {isLoading && <p className="text-sm text-muted-foreground">{mt("daybook.loadingTransfer")}</p>}
      {error && (
        <div className="space-y-2">
          <p role="alert">{error instanceof Error ? error.message : mt("daybook.unableToLoadTransfer")}</p>
          <Button type="button" variant="outline" onClick={() => void refetch()}>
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
          <TransferNotes t={t} data={data} />
        </div>
      )}
    </FormDialog>
  );
}

function TransferItemSearchContentSection({
  t,
  save,
}: {
  t: ReturnType<typeof useRetailTransferVoucher>;
  save: UseMutationResult<RetailTransferDocument, ClientErrorLike, void, unknown>;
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

// The item details, edit, create and import dialogs, with the state that opens them.
import { RestrictedStockItemDetails } from "./RestrictedStockItemDetails";
import { useState, type MouseEvent } from "react";
import { CombinedImportDialog } from "@/components/CombinedImportDialog";
import { StockItemCreateDialog } from "@/components/StockItemCreateDialog";
import { StockItemDetailsDialog } from "@/components/StockItemDetailsDialog";
import { StockItemEditDialog } from "@/components/StockItemEditDialog";

export function useStockItemRecordDialogs() {
  const [details, setDetails] = useState<{ open: boolean; id: number | null; name: string }>({
    open: false,
    id: null,
    name: "",
  });
  const [edit, setEdit] = useState<{ open: boolean; id: number | null }>({ open: false, id: null });
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  return {
    openDetails: (id: number, name: string) => setDetails({ open: true, id, name }),
    openEdit: (id: number, event: MouseEvent) => {
      event.stopPropagation();
      setEdit({ open: true, id });
    },
    openCreate: () => setCreateOpen(true),
    openImport: () => setImportOpen(true),
    dialogProps: {
      details,
      setDetailsOpen: (open: boolean) => setDetails((current) => ({ ...current, open })),
      edit,
      setEditOpen: (open: boolean) => setEdit((current) => ({ ...current, open })),
      createOpen,
      setCreateOpen,
      importOpen,
      setImportOpen,
    },
  };
}

type StockItemRecordDialogsProps = ReturnType<typeof useStockItemRecordDialogs>["dialogProps"];

export function StockItemRecordDialogs({
  details,
  setDetailsOpen,
  edit,
  setEditOpen,
  createOpen,
  setCreateOpen,
  importOpen,
  setImportOpen,
  financialFields,
  companyId,
}: StockItemRecordDialogsProps & { financialFields?: string[]; companyId?: number }) {
  return (
    <>
      {financialFields ? (
        <RestrictedStockItemDetails
          open={details.open && !!details.id}
          onOpenChange={setDetailsOpen}
          stockItemId={details.id ?? 0}
          stockItemName={details.name}
          fields={financialFields}
          companyId={companyId}
        />
      ) : (
        <StockItemDetailsDialog
          open={details.open && !!details.id}
          onOpenChange={setDetailsOpen}
          stockItemId={details.id ?? 0}
          stockItemName={details.name}
        />
      )}
      <StockItemEditDialog open={edit.open} onOpenChange={setEditOpen} stockItemId={edit.id} />
      <StockItemCreateDialog open={createOpen} onOpenChange={setCreateOpen} />
      <CombinedImportDialog open={importOpen} onOpenChange={setImportOpen} />
    </>
  );
}

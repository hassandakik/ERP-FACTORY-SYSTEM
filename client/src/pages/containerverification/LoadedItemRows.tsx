// Extracted from ./LoadedItemsCard.tsx: the inline edit and display cells of a loaded-item row.
import { Pencil, Save, Trash2, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { TableCell } from "@/components/ui/table";

import type { LoadedItem, LoadedItemDraft } from "./types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containerverificationCatalog } from "@/i18n/catalog/containerverification";

/** The cells being typed into; the row being added also says what goes where while it is still empty. */
export function LoadedItemEditCells({
  draft,
  setDraft,
  onSave,
  onCancel,
  isNew = false,
}: {
  isNew?: boolean;
  draft: LoadedItemDraft;
  setDraft: (draft: LoadedItemDraft) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const { t } = useModuleTranslation(containerverificationCatalog);
  return (
    <>
      <TableCell>
        <Input
          aria-label={t("containerverification.barcode")}
          placeholder={isNew ? t("containerverification.barcode") : undefined}
          data-testid={isNew ? "input-new-loaded-barcode" : undefined}
          value={draft.barcode}
          onChange={(e) => setDraft({ ...draft, barcode: e.target.value })}
          className="h-8 text-xs"
        />
      </TableCell>
      <TableCell>
        <Input
          aria-label={t("containerverification.item")}
          placeholder={isNew ? t("containerverification.name") : undefined}
          data-testid={isNew ? "input-new-loaded-name" : undefined}
          value={draft.itemName}
          onChange={(e) => setDraft({ ...draft, itemName: e.target.value })}
          className="h-8 text-xs"
        />
      </TableCell>
      <TableCell>
        <NumericInput
          aria-label={t("containerverification.qty")}
          data-testid={isNew ? "input-new-loaded-qty" : undefined}
          value={draft.qty}
          onChange={(e) => setDraft({ ...draft, qty: e.target.value })}
          className="h-8 text-xs w-14 text-end"
        />
      </TableCell>
      <TableCell>
        <NumericInput
          step="0.001"
          aria-label="Wt/Bale"
          value={draft.weightPerBale}
          onChange={(e) => setDraft({ ...draft, weightPerBale: e.target.value })}
          className="h-8 text-xs w-16 text-end"
        />
      </TableCell>
      <TableCell>
        <NumericInput
          step="0.01"
          aria-label="Price/Bale"
          value={draft.pricePerBale}
          onChange={(e) => setDraft({ ...draft, pricePerBale: e.target.value })}
          className="h-8 text-xs w-16 text-end"
        />
      </TableCell>
      <TableCell>
        <SaveSection onSave={onSave} onCancel={onCancel} />
      </TableCell>
    </>
  );
}

function SaveSection({ onSave, onCancel }: { onSave: () => void; onCancel: () => void }) {
  const { t } = useModuleTranslation(containerverificationCatalog);
  return (
    <div className="flex items-center gap-1">
      <Button aria-label={t("containerverification.save")} size="icon" variant="ghost" onClick={onSave}>
        <Save className="h-3 w-3" />
      </Button>
      <Button aria-label={t("containerverification.cancel")} size="icon" variant="ghost" onClick={onCancel}>
        <X className="h-3 w-3" />
      </Button>
    </div>
  );
}

export function LoadedItemDisplayCells({
  item,
  onEdit,
  onDelete,
}: {
  item: LoadedItem;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { t } = useModuleTranslation(containerverificationCatalog);
  return (
    <>
      <TableCell className="font-mono text-xs">{item.barcode}</TableCell>
      <TableCell className="text-xs">{item.itemName || "-"}</TableCell>
      <TableCell className="text-end font-mono text-xs">{item.qty}</TableCell>
      <TableCell className="text-end font-mono text-xs">
        {item.weightPerBale ? parseFloat(item.weightPerBale).toFixed(3) : "-"}
      </TableCell>
      <TableCell className="text-end font-mono text-xs">
        {item.pricePerBale ? parseFloat(item.pricePerBale).toFixed(2) : "-"}
      </TableCell>
      <TableCell>
        <div className="flex items-center gap-1">
          <Button aria-label={t("containerverification.edit")} size="icon" variant="ghost" onClick={onEdit}>
            <Pencil className="h-3 w-3" />
          </Button>
          <Button aria-label={t("containerverification.delete")} size="icon" variant="ghost" onClick={onDelete}>
            <Trash2 className="h-3 w-3" />
          </Button>
        </div>
      </TableCell>
    </>
  );
}

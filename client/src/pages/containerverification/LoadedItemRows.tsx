// Extracted from ./LoadedItemsCard.tsx: the inline edit fields and the row buttons of a loaded item.
import { Pencil, Save, Trash2, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";

import type { LoadedItemDraft } from "./types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containerverificationCatalog } from "@/i18n/catalog/containerverification";

/** One field being typed into; the row being added also says what goes where while it is still empty. */
export function LoadedItemField({
  field,
  draft,
  setDraft,
  isNew,
}: {
  field: keyof LoadedItemDraft;
  isNew: boolean;
  draft: LoadedItemDraft;
  setDraft: (draft: LoadedItemDraft) => void;
}) {
  const { t } = useModuleTranslation(containerverificationCatalog);
  const whenNew = (text: string) => (isNew ? text : undefined);
  switch (field) {
    case "barcode":
      return (
        <Input
          aria-label={t("containerverification.barcode")}
          placeholder={whenNew(t("containerverification.barcode"))}
          data-testid={whenNew("input-new-loaded-barcode")}
          value={draft.barcode}
          onChange={(e) => setDraft({ ...draft, barcode: e.target.value })}
          className="h-8 text-xs"
        />
      );
    case "itemName":
      return (
        <Input
          aria-label={t("containerverification.item")}
          placeholder={whenNew(t("containerverification.name"))}
          data-testid={whenNew("input-new-loaded-name")}
          value={draft.itemName}
          onChange={(e) => setDraft({ ...draft, itemName: e.target.value })}
          className="h-8 text-xs"
        />
      );
    case "qty":
      return (
        <NumericInput
          aria-label={t("containerverification.qty")}
          data-testid={whenNew("input-new-loaded-qty")}
          value={draft.qty}
          onChange={(e) => setDraft({ ...draft, qty: e.target.value })}
          className="h-8 text-xs w-14 text-end"
        />
      );
    case "weightPerBale":
      return (
        <NumericInput
          step="0.001"
          aria-label="Wt/Bale"
          value={draft.weightPerBale}
          onChange={(e) => setDraft({ ...draft, weightPerBale: e.target.value })}
          className="h-8 text-xs w-16 text-end"
        />
      );
    default:
      return (
        <NumericInput
          step="0.01"
          aria-label="Price/Bale"
          value={draft.pricePerBale}
          onChange={(e) => setDraft({ ...draft, pricePerBale: e.target.value })}
          className="h-8 text-xs w-16 text-end"
        />
      );
  }
}

export function LoadedItemEditButtons({ onSave, onCancel }: { onSave: () => void; onCancel: () => void }) {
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

export function LoadedItemRowButtons({ onEdit, onDelete }: { onEdit: () => void; onDelete: () => void }) {
  const { t } = useModuleTranslation(containerverificationCatalog);
  return (
    <div className="flex items-center gap-1">
      <Button aria-label={t("containerverification.edit")} size="icon" variant="ghost" onClick={onEdit}>
        <Pencil className="h-3 w-3" />
      </Button>
      <Button aria-label={t("containerverification.delete")} size="icon" variant="ghost" onClick={onDelete}>
        <Trash2 className="h-3 w-3" />
      </Button>
    </div>
  );
}

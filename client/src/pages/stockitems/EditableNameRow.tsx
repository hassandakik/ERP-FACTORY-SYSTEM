import { Check, Pencil, Trash2, X } from "lucide-react";
import type { UseMutationResult } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { confirmDestructive } from "@/components/ConfirmHost";
import type { ClientErrorLike } from "@/lib/clientError";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";

const ICON_BUTTON = { type: "button", size: "icon", variant: "ghost" } as const;

interface EditableNameRowProps {
  entry: { id: number; name: string };
  kind: "category" | "grade";
  editing: boolean;
  draftName: string;
  setDraftName: (name: string) => void;
  /** Starts renaming an entry, or stops with null. */
  onEdit: (id: number | null) => void;
  rename: UseMutationResult<Response, ClientErrorLike, { id: number; name: string }, unknown>;
  remove: UseMutationResult<Response, ClientErrorLike, number, unknown>;
}

/** A category or grade in its list, with rename and delete. */
export function EditableNameRow({ editing, ...props }: EditableNameRowProps) {
  return (
    <div className="flex items-center gap-2 group">
      {editing ? <RenameEntry {...props} /> : <SavedEntry {...props} />}
    </div>
  );
}

/** Escape cancels the rename and leaves the dialog open. */
function RenameEntry({
  entry,
  kind,
  draftName,
  setDraftName,
  onEdit,
  rename,
}: Omit<EditableNameRowProps, "editing" | "remove">) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const save = () => {
    const name = draftName.trim();
    if (name) rename.mutate({ id: entry.id, name });
  };
  const stopEditing = () => {
    onEdit(null);
    setDraftName("");
  };
  return (
    <>
      <Input
        value={draftName}
        onChange={(event) => setDraftName(event.target.value)}
        className="flex-1 h-8 text-sm"
        autoFocus
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            save();
          }
          if (event.key === "Escape") stopEditing();
        }}
        data-testid={`input-edit-${kind}-${entry.id}`}
      />
      <Button
        {...ICON_BUTTON}
        onClick={save}
        disabled={rename.isPending}
        aria-label={t("stock-items.save")}
        data-testid={`button-save-${kind}-${entry.id}`}
      >
        <Check className="h-4 w-4 text-success-soft-foreground" />
      </Button>
      <Button
        {...ICON_BUTTON}
        onClick={stopEditing}
        aria-label={t("stock-items.cancel")}
        data-testid={`button-cancel-${kind}-${entry.id}`}
      >
        <X className="h-4 w-4" />
      </Button>
    </>
  );
}

function SavedEntry({
  entry,
  kind,
  setDraftName,
  onEdit,
  remove,
}: Omit<EditableNameRowProps, "editing" | "draftName" | "rename">) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <>
      <span className="flex-1 text-sm px-2 py-1.5 rounded-md hover:bg-muted/50 cursor-default">{entry.name}</span>
      <Button
        {...ICON_BUTTON}
        onClick={() => {
          onEdit(entry.id);
          setDraftName(entry.name);
        }}
        aria-label={t("stock-items.edit")}
        data-testid={`button-edit-${kind}-${entry.id}`}
      >
        <Pencil className="h-3.5 w-3.5" />
      </Button>
      <Button
        {...ICON_BUTTON}
        onClick={voidAsync(async () => {
          if (await confirmDestructive(t("stock-items.delete"))) remove.mutate(entry.id);
        })}
        disabled={remove.isPending}
        aria-label={t("stock-items.delete")}
        data-testid={`button-delete-${kind}-${entry.id}`}
      >
        <Trash2 className="h-3.5 w-3.5 text-destructive" />
      </Button>
    </>
  );
}

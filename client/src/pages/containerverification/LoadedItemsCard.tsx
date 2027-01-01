/**
 * The loaded-items editor of the container verification page.
 *
 * The add row and the inline edit row are drafts: they exist only while a row
 * is being typed into, and nothing outside this card ever reads them. So the
 * card keeps that state and the page keeps the data, and the two meet at four
 * callbacks. The write callbacks are awaited rather than fired and forgotten,
 * because a draft may only be cleared once the server has actually taken it —
 * on failure the row stays open with what was typed still in it.
 *
 * Extracted from ContainerVerification.tsx during the god-file split.
 */
import { useState } from "react";
import { Plus, RefreshCw, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

import type { LoadedItem, LoadedItemDraft } from "./types";
import { LoadedItemEditButtons, LoadedItemField, LoadedItemRowButtons } from "./LoadedItemRows";
import { panelsText } from "@/i18n/catalog/panels";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containerverificationCatalog, type containerverificationText } from "@/i18n/catalog/containerverification";
import { formatCount } from "@/lib/format";
import { sumRows } from "@/lib/sumRows";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";

const EMPTY_DRAFT: LoadedItemDraft = {
  barcode: "",
  itemName: "",
  qty: "0",
  weightPerBale: "0",
  pricePerBale: "0",
};

/** Stands for the row being added; it has no number until the server has taken it. */
const NEW_ITEM: LoadedItem = { ...EMPTY_DRAFT, id: -1, containerId: 0, qty: 0 };

function draftOf(item: LoadedItem): LoadedItemDraft {
  return {
    barcode: item.barcode,
    itemName: item.itemName || "",
    qty: String(item.qty),
    weightPerBale: item.weightPerBale || "0",
    pricePerBale: item.pricePerBale || "0",
  };
}

/** What is loaded, each cell showing its input while the row is being typed into. */
function loadedItemColumns(
  t: typeof containerverificationText,
  items: LoadedItem[],
  fieldOf: (item: LoadedItem, field: keyof LoadedItemDraft) => React.ReactNode
): DataTableColumn<LoadedItem>[] {
  return [
    {
      id: "barcode",
      header: t("containerverification.barcode"),
      className: "font-mono text-xs",
      cell: (item) => fieldOf(item, "barcode") ?? item.barcode,
    },
    {
      id: "item",
      header: t("containerverification.item"),
      className: "text-xs",
      cell: (item) => fieldOf(item, "itemName") ?? (item.itemName || "-"),
    },
    {
      id: "quantity",
      header: t("containerverification.qty"),
      numeric: true,
      className: "font-mono text-xs",
      cell: (item) => fieldOf(item, "qty") ?? item.qty,
      total: items.length > 0 ? () => formatCount(sumRows(items, (item) => item.qty)) : undefined,
    },
    {
      id: "weight",
      header: "Wt/Bale",
      numeric: true,
      className: "font-mono text-xs",
      cell: (item) =>
        fieldOf(item, "weightPerBale") ?? (item.weightPerBale ? parseFloat(item.weightPerBale).toFixed(3) : "-"),
    },
    {
      id: "price",
      header: "Price/Bale",
      numeric: true,
      className: "font-mono text-xs",
      cell: (item) =>
        fieldOf(item, "pricePerBale") ?? (item.pricePerBale ? parseFloat(item.pricePerBale).toFixed(2) : "-"),
    },
  ];
}

export function LoadedItemsCard({
  items,
  autoPopulatePending,
  onAutoPopulate,
  onImportClick,
  onAdd,
  onUpdate,
  onDelete,
}: {
  items: LoadedItem[];
  autoPopulatePending: boolean;
  onAutoPopulate: () => void;
  onImportClick: () => void;
  onAdd: (draft: LoadedItemDraft) => Promise<unknown>;
  onUpdate: (id: number, draft: LoadedItemDraft) => Promise<unknown>;
  onDelete: (id: number) => void;
}) {
  const { t, tNode } = useModuleTranslation(containerverificationCatalog);
  const [addingItem, setAddingItem] = useState(false);
  const [newItem, setNewItem] = useState<LoadedItemDraft>(EMPTY_DRAFT);
  const [editingItemId, setEditingItemId] = useState<number | null>(null);
  const [editItemData, setEditItemData] = useState<LoadedItemDraft>(EMPTY_DRAFT);

  // The page's mutations already report their own failures; the drafts simply
  // stay put so nothing typed is lost.
  const submitNew = async () => {
    try {
      await onAdd(newItem);
      setAddingItem(false);
      setNewItem(EMPTY_DRAFT);
    } catch {
      /* handled by the caller */
    }
  };

  const submitEdit = async (id: number) => {
    try {
      await onUpdate(id, editItemData);
      setEditingItemId(null);
    } catch {
      /* handled by the caller */
    }
  };

  const startEdit = (item: LoadedItem) => {
    setEditingItemId(item.id);
    setEditItemData(draftOf(item));
  };

  /** The input for a row that is being typed into, or null for a row that is only shown. */
  const fieldOf = (item: LoadedItem, field: keyof LoadedItemDraft) => {
    if (item === NEW_ITEM) return <LoadedItemField isNew field={field} draft={newItem} setDraft={setNewItem} />;
    if (editingItemId !== item.id) return null;
    return <LoadedItemField isNew={false} field={field} draft={editItemData} setDraft={setEditItemData} />;
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-sm">{tNode("containerverification.loadedItems", { count: items.length })}</CardTitle>
        <div className="flex items-center gap-2">
          {items.length === 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={onAutoPopulate}
              disabled={autoPopulatePending}
              data-testid="button-load-from-pos"
            >
              <RefreshCw className={`me-1 h-3 w-3 ${autoPopulatePending ? "animate-spin" : ""}`} />
              {t("containerverification.loadPos")}
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={onImportClick} data-testid="button-import-loaded">
            <Upload className="me-1 h-3 w-3" />
            {t("containerverification.import")}
          </Button>
          <Button size="sm" onClick={() => setAddingItem(true)} data-testid="button-add-loaded">
            <Plus className="me-1 h-3 w-3" />
            {t("containerverification.add")}
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <div className="max-h-80 overflow-y-auto">
          <DataTable
            rows={[...(addingItem ? [NEW_ITEM] : []), ...items]}
            rowKey={(item) => (item === NEW_ITEM ? "new" : item.id)}
            emptyMessage={t("containerverification.noLoadedItemsAdd")}
            columns={[
              ...loadedItemColumns(t, items, fieldOf),
              {
                id: "actions",
                header: "",
                label: panelsText("panels.actions"),
                width: "4rem",
                phone: "actions",
                cell: (item) => {
                  if (item === NEW_ITEM)
                    return (
                      <LoadedItemEditButtons onSave={voidAsync(submitNew)} onCancel={() => setAddingItem(false)} />
                    );
                  if (editingItemId === item.id)
                    return (
                      <LoadedItemEditButtons
                        onSave={voidAsync(() => submitEdit(item.id))}
                        onCancel={() => setEditingItemId(null)}
                      />
                    );
                  return <LoadedItemRowButtons onEdit={() => startEdit(item)} onDelete={() => onDelete(item.id)} />;
                },
              },
            ]}
          />
        </div>
      </CardContent>
    </Card>
  );
}

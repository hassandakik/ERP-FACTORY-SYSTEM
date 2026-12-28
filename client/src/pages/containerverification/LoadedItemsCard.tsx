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
import { ActionsHead } from "@/components/ui/actions-head";
import { useState } from "react";
import { Plus, RefreshCw, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

import type { LoadedItem, LoadedItemDraft } from "./types";
import { LoadedItemDisplayCells, LoadedItemEditCells } from "./LoadedItemRows";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containerverificationCatalog } from "@/i18n/catalog/containerverification";
import { TableTotals } from "@/components/ui/table-totals";
import { formatCount } from "@/lib/format";
import { sumRows } from "@/lib/sumRows";

const EMPTY_DRAFT: LoadedItemDraft = {
  barcode: "",
  itemName: "",
  qty: "0",
  weightPerBale: "0",
  pricePerBale: "0",
};

function draftOf(item: LoadedItem): LoadedItemDraft {
  return {
    barcode: item.barcode,
    itemName: item.itemName || "",
    qty: String(item.qty),
    weightPerBale: item.weightPerBale || "0",
    pricePerBale: item.pricePerBale || "0",
  };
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
          <Table mobileLayout="cards">
            <BarcodeTableHeader />
            <TableBody>
              {addingItem && (
                <TableRow>
                  <LoadedItemEditCells
                    isNew
                    draft={newItem}
                    setDraft={setNewItem}
                    onSave={voidAsync(submitNew)}
                    onCancel={() => setAddingItem(false)}
                  />
                </TableRow>
              )}
              {items.map((item) => (
                <TableRow key={item.id}>
                  {editingItemId === item.id ? (
                    <LoadedItemEditCells
                      draft={editItemData}
                      setDraft={setEditItemData}
                      onSave={voidAsync(() => submitEdit(item.id))}
                      onCancel={() => setEditingItemId(null)}
                    />
                  ) : (
                    <LoadedItemDisplayCells
                      item={item}
                      onEdit={() => startEdit(item)}
                      onDelete={() => onDelete(item.id)}
                    />
                  )}
                </TableRow>
              ))}
              {items.length === 0 && !addingItem && <NoLoadedItemsRow />}
            </TableBody>
            <LoadedItemsTotals items={items} />
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}

function NoLoadedItemsRow() {
  const { t } = useModuleTranslation(containerverificationCatalog);
  return (
    <TableRow>
      <TableCell colSpan={6} className="text-center text-muted-foreground text-sm py-6">
        {t("containerverification.noLoadedItemsAdd")}
      </TableCell>
    </TableRow>
  );
}

function BarcodeTableHeader() {
  const { t } = useModuleTranslation(containerverificationCatalog);
  return (
    <TableHeader className="sticky top-0 z-30 bg-background">
      <TableRow>
        <TableHead>{t("containerverification.barcode")}</TableHead>
        <TableHead>{t("containerverification.item")}</TableHead>
        <TableHead className="text-end">{t("containerverification.qty")}</TableHead>
        <TableHead className="text-end">Wt/Bale</TableHead>
        <TableHead className="text-end">Price/Bale</TableHead>
        <ActionsHead className="w-16" />
      </TableRow>
    </TableHeader>
  );
}

function LoadedItemsTotals({ items }: { items: readonly LoadedItem[] }) {
  if (items.length === 0) return null;
  return <TableTotals labelSpan={2} totals={[formatCount(sumRows(items, (item) => item.qty))]} trailing={3} />;
}

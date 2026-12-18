import { searchAny } from "@shared/searchNormalization";
import type { ClientErrorLike } from "@/lib/clientError";
/**
 * CreateTransferDialog — extracted sub-component.
 *
 * Extracted from PosTransferOrders.tsx during the Phase 4 god-file split.
 */
import { useState, useMemo, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import type { InventoryItem, NewTransferItem } from "../types";
import { fmtQty } from "../utils";
import { SearchField } from "@/components/ui/search-field";
import { TransferLocationSelects } from "./TransferLocationSelects";
import { NewTransferItemsTable } from "./NewTransferItemsTable";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

export function CreateTransferDialog({
  open,
  onClose,
  myLocations,
}: {
  open: boolean;
  onClose: () => void;
  myLocations: { id: number; name: string }[];
}) {
  const { t } = useModuleTranslation(posCatalog);

  const { toast } = useToast();
  const [sourceId, setSourceId] = useState<string>("");
  const [destId, setDestId] = useState<string>("");
  const [items, setItems] = useState<NewTransferItem[]>([]);
  const [notes, setNotes] = useState("");
  const [itemSearch, setItemSearch] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  // All company locations for destination
  const { data: allLocations = [] } = useQuery<{ id: number; name: string }[]>({
    queryKey: [API.locations.list.path],
    enabled: open,
  });

  // Inventory of the selected source location. This picker only needs item
  // identity + quantity, so use the compact bandwidth-safe contract.
  const { data: sourceInventory = [] } = useQuery<InventoryItem[]>({
    queryKey: ["/api/inventory/light", sourceId],
    queryFn: async () => {
      const res = await fetch(`/api/locations/${sourceId}/inventory/light`, { credentials: "include" });
      return res.ok ? res.json() : [];
    },
    enabled: !!sourceId && open,
  });

  const addedIds = useMemo(() => new Set(items.map((i) => i.stockItemId)), [items]);

  const searchMatches = useMemo(() => {
    return sourceInventory
      .filter((i) => {
        const id = i.stockItemId ?? i.id;
        const name = i.stockItemName ?? i.name ?? "";
        return id !== undefined && !addedIds.has(id) && searchAny(itemSearch, name, i.stockItemCode, i.code);
      })
      .slice(0, 40);
  }, [itemSearch, sourceInventory, addedIds]);

  const addItem = (inv: InventoryItem) => {
    const id = inv.stockItemId ?? inv.id;
    if (id === undefined) return;
    const name = inv.stockItemName ?? inv.name ?? "";
    setItems((p) => [...p, { stockItemId: id, stockItemName: name, quantity: "" }]);
    setItemSearch("");
    setTimeout(() => searchRef.current?.focus(), 30);
  };

  const updateQty = (idx: number, val: string) =>
    setItems((p) => p.map((it, i) => (i === idx ? { ...it, quantity: val } : it)));

  const removeItem = (idx: number) => setItems((p) => p.filter((_, i) => i !== idx));

  const reset = () => {
    setSourceId("");
    setDestId("");
    setItems([]);
    setNotes("");
    setItemSearch("");
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const createMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        sourceLocationId: parseInt(sourceId),
        destinationLocationId: parseInt(destId),
        notes: notes.trim() || undefined,
        items: items.map((i) => ({
          stockItemId: i.stockItemId,
          stockItemName: i.stockItemName,
          sourceLocationId: parseInt(sourceId),
          quantity: i.quantity,
        })),
        optional: true, // POS-created transfers go for admin review
      };
      const res = await fetch(API.stockTransfers.root.path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: "Unknown error" }));
        throw new Error(err.message || "Failed to create transfer");
      }
      return res.json();
    },
    onSuccess: () => {
      toast({
        title: t("pos.createTransferDialog.transferCreated"),
        description: t("pos.createTransferDialog.submittedForAdminReview"),
      });
      void queryClient.invalidateQueries({ queryKey: ["/api/stock-transfers/list"] });
      handleClose();
    },
    onError: (err: ClientErrorLike) => {
      toast({ title: t("pos.createTransferDialog.saveFailed"), description: err.message, variant: "destructive" });
    },
  });

  const canSubmit =
    !!sourceId && !!destId && sourceId !== destId && items.length > 0 && items.every((i) => parseFloat(i.quantity) > 0);

  const destOptions = allLocations.filter((l) => String(l.id) !== sourceId);

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) handleClose();
      }}
    >
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("pos.createTransferDialog.newTransfer")}</DialogTitle>
          <DialogDescription>{t("pos.createTransferDialog.createAStockTransferBetweenYour")}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-1">
          {/* Source & Destination */}
          <TransferLocationSelects
            sourceId={sourceId}
            setSourceId={setSourceId}
            setItems={setItems}
            setItemSearch={setItemSearch}
            myLocations={myLocations}
            destId={destId}
            setDestId={setDestId}
            destOptions={destOptions}
          />

          {/* Item search */}
          {sourceId && (
            <div className="space-y-2">
              <label className="text-xs font-medium text-muted-foreground">
                {t("pos.createTransferDialog.addItems")}
              </label>
              <SearchField
                ref={searchRef}
                placeholder={t("pos.createTransferDialog.searchItemsToAdd")}
                value={itemSearch}
                onValueChange={setItemSearch}
                className="text-sm"
                data-testid="input-item-search"
              />
              {itemSearch && searchMatches.length > 0 && (
                <div className="border rounded-md overflow-hidden max-h-48 overflow-y-auto">
                  {searchMatches.map((inv) => {
                    const qty = Number(inv.quantity ?? 0) || 0;
                    const itemId = inv.stockItemId ?? inv.id;
                    return (
                      <button
                        key={itemId}
                        type="button"
                        onClick={() => addItem(inv)}
                        className="w-full text-start px-3 py-2 text-sm border-b last:border-b-0 flex items-center justify-between gap-2 hover-elevate"
                        data-testid={`button-add-item-${itemId}`}
                      >
                        <span className="font-medium truncate">{inv.stockItemName ?? inv.name}</span>
                        <span className="text-xs text-muted-foreground shrink-0 font-mono">
                          {qty > 0 ? fmtQty(qty) : "0"} {t("pos.createTransferDialog.inStock")}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
              {itemSearch && searchMatches.length === 0 && (
                <p className="text-xs text-muted-foreground px-1">
                  {t("pos.createTransferDialog.noMatchingItemsFound")}
                </p>
              )}
            </div>
          )}

          {/* Items table */}
          {items.length > 0 && <NewTransferItemsTable items={items} onQuantity={updateQty} onRemove={removeItem} />}

          {/* Notes */}
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground">
              {t("pos.createTransferDialog.notesOptional")}
            </label>
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t("pos.createTransferDialog.addANote")}
              className="text-sm resize-none"
              rows={2}
              data-testid="textarea-notes"
            />
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-1">
            <Button variant="outline" onClick={handleClose} data-testid="button-cancel-create">
              {t("pos.createTransferDialog.cancel")}
            </Button>
            <Button
              onClick={() => createMutation.mutate()}
              disabled={!canSubmit || createMutation.isPending}
              data-testid="button-submit-create"
            >
              {createMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin me-1.5" />
              ) : (
                <Save className="h-4 w-4 me-1.5" />
              )}
              {t("pos.createTransferDialog.submitForReview")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── View-only dialog ─────────────────────────────────────────────────────────

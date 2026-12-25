import { useState } from "react";
import { Loader2, Check, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StockItemDraft, PriceUpdateDraft } from "./chatWidgetTypes";
import { SelectContent, SelectItem, SelectTrigger, SelectValue, Select } from "@/components/ui/select";
import { StockConfirmationHeading } from "./StockConfirmationHeading";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { chatCatalog } from "@/i18n/catalog/chat";
export { StockAdjustmentConfirmCard, VoucherSearchResultsCard } from "./StockAdjustmentConfirmCard";

// ── Stock Item Confirmation Card ────────────────────────────────────
export function StockItemConfirmCard({
  draft,
  onConfirm,
  onDismiss,
  isSubmitting,
}: {
  draft: StockItemDraft;
  onConfirm: (resolved: StockItemDraft) => void;
  onDismiss: () => void;
  isSubmitting: boolean;
}) {
  const { t } = useModuleTranslation(chatCatalog);
  const [name, setName] = useState(draft.name);
  const [code, setCode] = useState(draft.code);
  const [uom, setUom] = useState(draft.uom);
  const [groupId, setGroupId] = useState<number | null>(draft.stockGroupId);
  const [groupName, setGroupName] = useState(draft.stockGroupName);

  const handleGroupChange = (val: string) => {
    const id = parseInt(val, 10);
    const found = draft.groupCandidates.find((g) => g.id === id);
    setGroupId(id);
    setGroupName(found?.name ?? "");
  };

  const handleConfirm = () => {
    onConfirm({ ...draft, name, code, uom, stockGroupId: groupId, stockGroupName: groupName });
  };

  return (
    <div
      className="mt-2 rounded-md border border-success-soft-border bg-success-soft overflow-hidden"
      data-testid="stock-item-confirm-card"
    >
      <StockConfirmationHeading {...{ onDismiss, isSubmitting }} />
      <div className="px-3 py-3 space-y-2 text-sm">
        <div className="grid grid-cols-2 gap-2">
          <label className="block space-y-1">
            <span className="text-xs text-muted-foreground font-medium">{t("chat.itemName")}</span>
            <input
              className="w-full rounded-md border bg-background px-2 py-1 text-sm"
              value={name}
              onChange={(e) => setName(e.target.value)}
              data-testid="input-stock-item-name"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-muted-foreground font-medium">{t("chat.code")}</span>
            <input
              className="w-full rounded-md border bg-background px-2 py-1 text-sm uppercase"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              data-testid="input-stock-item-code"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-muted-foreground font-medium">UOM</span>
            <input
              className="w-full rounded-md border bg-background px-2 py-1 text-sm uppercase"
              value={uom}
              onChange={(e) => setUom(e.target.value.toUpperCase())}
              data-testid="input-stock-item-uom"
            />
          </label>
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground font-medium">{t("chat.stockGroup")}</label>
            {draft.groupCandidates.length > 0 ? (
              <Select
                value={String(groupId ?? "") || "__none__"}
                onValueChange={(value) => handleGroupChange(value === "__none__" ? "" : value)}
              >
                <SelectTrigger
                  className="h-8 w-full text-sm"
                  data-testid="select-stock-item-group"
                  aria-label={t("chat.stockGroup")}
                >
                  <SelectValue placeholder={t("chat.selectGroup")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">{t("chat.selectGroup")}</SelectItem>
                  {draft.groupCandidates.map((g) => (
                    <SelectItem key={g.id} value={String(g.id)}>
                      {g.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <input
                className="w-full rounded-md border bg-background px-2 py-1 text-sm"
                value={groupName}
                aria-label={t("chat.stockGroup")}
                readOnly
              />
            )}
          </div>
        </div>
        {!groupId && <p className="text-xs text-warning-soft-foreground">{t("chat.stockGroupRequired")}</p>}
      </div>
      <div className="px-3 pb-3 flex items-center gap-2 justify-end">
        <Button
          size="sm"
          variant="outline"
          onClick={onDismiss}
          disabled={isSubmitting}
          data-testid="button-cancel-stock-item"
        >
          {t("chat.cancel")}
        </Button>
        <Button
          size="sm"
          onClick={handleConfirm}
          disabled={isSubmitting || !name.trim() || !code.trim() || !uom.trim() || !groupId}
          data-testid="button-confirm-stock-item"
        >
          {isSubmitting ? <Loader2 className="h-3 w-3 animate-spin me-1" /> : <Check className="h-3 w-3 me-1" />}
          {t("chat.createItem")}
        </Button>
      </div>
    </div>
  );
}

// ── Price Update Confirmation Card ──────────────────────────────────
export function PriceUpdateConfirmCard({
  draft,
  onConfirm,
  onDismiss,
  isSubmitting,
}: {
  draft: PriceUpdateDraft;
  onConfirm: (resolved: PriceUpdateDraft) => void;
  onDismiss: () => void;
  isSubmitting: boolean;
}) {
  const { t, tNode } = useModuleTranslation(chatCatalog);
  const [itemId, setItemId] = useState(draft.stockItemId);
  const [itemName, setItemName] = useState(draft.stockItemName);
  const [itemCode, setItemCode] = useState(draft.stockItemCode);
  const [locationId, setLocationId] = useState<number | null>(draft.locationId);
  const [locationName, setLocationName] = useState(draft.locationName);
  const [price, setPrice] = useState(String(draft.newPrice));

  const handleItemChange = (val: string) => {
    const id = parseInt(val, 10);
    const found = draft.itemCandidates.find((c) => c.id === id);
    setItemId(id);
    setItemName(found?.name ?? "");
    setItemCode(found?.code ?? "");
  };

  const handleLocationChange = (val: string) => {
    const id = parseInt(val, 10);
    const found = draft.allLocations.find((l) => l.id === id);
    setLocationId(id);
    setLocationName(found?.name ?? "");
  };

  const priceNum = parseFloat(price);
  const valid = itemId > 0 && locationId && !isNaN(priceNum) && priceNum > 0;

  return (
    <div
      className="mt-2 rounded-md border border-violet-500/30 bg-violet-500/5 overflow-hidden"
      data-testid="price-update-confirm-card"
    >
      <div className="px-3 py-2 bg-violet-500/10 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Search className="h-4 w-4 text-violet-600 dark:text-violet-400 shrink-0" />
          <span className="text-sm font-semibold text-violet-700 dark:text-violet-400">
            {t("chat.updatePriceList")}
          </span>
        </div>
        <DismissButton onDismiss={onDismiss} isSubmitting={isSubmitting} />
      </div>
      <div className="px-3 py-3 space-y-2 text-sm">
        <div className="space-y-1">
          <label className="text-xs text-muted-foreground font-medium">{t("chat.stockItem")}</label>
          {draft.itemCandidates.length > 1 ? (
            <Select value={String(itemId)} onValueChange={handleItemChange}>
              <SelectTrigger
                className="h-8 w-full text-sm"
                data-testid="select-price-item"
                aria-label={t("chat.stockItem")}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {draft.itemCandidates.map((c) => (
                  <SelectItem key={c.id} value={String(c.id)}>
                    {c.name} ({c.code})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <p className="text-sm font-medium">
              {itemName} <span className="text-xs text-muted-foreground">({itemCode})</span>
            </p>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground font-medium">{t("chat.priceGroupLocation")}</label>
            {draft.allLocations.length > 0 ? (
              <Select
                value={String(locationId ?? "") || "__none__"}
                onValueChange={(value) => handleLocationChange(value === "__none__" ? "" : value)}
              >
                <SelectTrigger
                  className="h-8 w-full text-sm"
                  data-testid="select-price-location"
                  aria-label={t("chat.priceGroupLocation")}
                >
                  <SelectValue placeholder={t("chat.select")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">{t("chat.select")}</SelectItem>
                  {draft.allLocations.map((l) => (
                    <SelectItem key={l.id} value={String(l.id)}>
                      {l.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <p className="text-sm font-medium">{locationName || "—"}</p>
            )}
          </div>
          <label className="block space-y-1">
            <span className="text-xs text-muted-foreground font-medium">{t("chat.newPrice")}</span>
            <input
              type="number"
              min="0"
              step="0.01"
              className="w-full rounded-md border bg-background px-2 py-1 text-sm"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              data-testid="input-new-price"
            />
          </label>
        </div>
        {locationId && draft.followerCount > 0 && (
          <p className="text-xs text-violet-600 dark:text-violet-400">
            {tNode("chat.priceGroupFollower", {
              count: Number(draft.followerCount),
              followerCount: draft.followerCount,
            })}
          </p>
        )}
      </div>
      <div className="px-3 pb-3 flex items-center gap-2 justify-end">
        <Button
          size="sm"
          variant="outline"
          onClick={onDismiss}
          disabled={isSubmitting}
          data-testid="button-cancel-price-update"
        >
          {t("chat.cancel")}
        </Button>
        <Button
          size="sm"
          onClick={() =>
            onConfirm({
              ...draft,
              stockItemId: itemId,
              stockItemName: itemName,
              stockItemCode: itemCode,
              locationId,
              locationName,
              newPrice: priceNum,
            })
          }
          disabled={isSubmitting || !valid}
          data-testid="button-confirm-price-update"
        >
          {isSubmitting ? <Loader2 className="h-3 w-3 animate-spin me-1" /> : <Check className="h-3 w-3 me-1" />}
          {t("chat.updatePrice")}
        </Button>
      </div>
    </div>
  );
}

function DismissButton({ onDismiss, isSubmitting }: { onDismiss: () => void; isSubmitting: boolean }) {
  const { t } = useModuleTranslation(chatCatalog);
  return (
    <Button
      aria-label={t("chat.dismiss")}
      variant="ghost"
      size="icon"
      className="h-5 w-5"
      onClick={onDismiss}
      disabled={isSubmitting}
    >
      <X className="h-3 w-3" />
    </Button>
  );
}

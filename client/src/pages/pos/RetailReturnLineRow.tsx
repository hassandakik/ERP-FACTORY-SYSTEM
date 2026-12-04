// Extracted from ./RetailReturnDialogContent.tsx: one sale line in the return dialog.
import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RetailPhotoGallery } from "@/pages/retail/RetailProductImage";
import { money, type RetailSale } from "./retailPosTypes";
import type { ReturnLine } from "./RetailReturnDialogContent";

export function RetailReturnLineRow({
  line,
  chosen,
  canOverride,
  updateLine,
}: {
  line: RetailSale["items"][number];
  chosen: ReturnLine;
  canOverride: boolean;
  updateLine: (id: number, patch: Partial<ReturnLine>) => void;
}) {
  const available = Math.max(0, line.quantity - line.returnedQuantity);
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-md border p-2">
      <RetailPhotoGallery
        images={line.imageUrls ?? []}
        title={`${line.name} · ${line.color}/${line.size}`}
        imageClassName="h-12 w-12 rounded"
      />
      <div className="min-w-[180px] flex-1 text-sm">
        <strong>{line.name}</strong>
        <div className="text-xs text-muted-foreground">
          {line.color} / {line.size} · {line.barcode}
        </div>
        <div className="text-xs text-muted-foreground">
          Remaining {available} · Refund / unit {money(line.grossUnitPrice ?? line.unitPrice)}
        </div>
        {line.sackOrigin && (
          <div className="text-xs text-muted-foreground">
            Original sale: {line.sackOrigin.sacks.map((s) => `${s.sackReference}: ${s.quantity}`).join(" · ")}
            {line.sackOrigin.legacyQuantity ? ` · Untracked: ${line.sackOrigin.legacyQuantity}` : ""}
          </div>
        )}
      </div>
      <div className="flex items-center gap-1">
        <Button
          type="button"
          size="icon"
          variant="outline"
          className="h-8 w-8"
          disabled={chosen.quantity <= 0}
          onClick={() => updateLine(line.id, { quantity: chosen.quantity - 1 })}
          aria-label={`Decrease return quantity for ${line.name}`}
        >
          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
        <span className="w-6 text-center">{chosen.quantity}</span>
        <Button
          type="button"
          size="icon"
          variant="outline"
          className="h-8 w-8"
          disabled={chosen.quantity >= available}
          onClick={() => updateLine(line.id, { quantity: chosen.quantity + 1 })}
          aria-label={`Increase return quantity for ${line.name}`}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      </div>
      <label className="flex items-center gap-2 text-xs">
        <input
          type="checkbox"
          checked={chosen.restock}
          disabled={!canOverride}
          onChange={(event) => updateLine(line.id, { restock: event.target.checked })}
        />
        Restock
      </label>
      {chosen.quantity > 0 && !chosen.restock && (
        <span className="text-xs text-amber-700 dark:text-amber-300">Damaged / not sellable</span>
      )}
    </div>
  );
}

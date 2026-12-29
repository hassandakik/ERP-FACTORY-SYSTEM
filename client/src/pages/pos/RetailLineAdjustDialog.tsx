import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { money, retailItemBrandCategory, type CartLine, type RetailLineDiscountType } from "./retailPosTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog, posText } from "@/i18n/catalog/pos";

export interface LineAdjustment {
  priceOverride: number | null;
  discountType: RetailLineDiscountType;
  discountValue: number;
  discountReason: string | null;
}

type Mode = "none" | "percent" | "fixed" | "override";

function modeOf(line: CartLine): Mode {
  if (line.priceOverride !== null && line.priceOverride !== undefined) return "override";
  if (line.discountType === "percent") return "percent";
  if (line.discountType === "fixed") return "fixed";
  return "none";
}

/**
 * Per-line discount / price override. The list price is never edited here — the dialog only
 * records what the cashier entered; the server snapshots original / discount / final price and
 * enforces company approval rules. Only discounts require a reason.
 */
export function RetailLineAdjustDialog({
  line,
  initialMode,
  onClose,
  onApply,
}: {
  line: CartLine | null;
  initialMode?: Mode;
  onClose: () => void;
  onApply: (line: CartLine, adjustment: LineAdjustment) => void;
}) {
  const { t } = useModuleTranslation(posCatalog);

  const [mode, setMode] = useState<Mode>("none");
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");

  useEffect(() => {
    if (!line) return;
    const nextMode = initialMode ?? modeOf(line);
    setMode(nextMode);
    if (nextMode === "override") setValue(String(line.priceOverride ?? line.promotion?.promotionPrice ?? line.price));
    else if (nextMode === "percent" || nextMode === "fixed") setValue(String(line.discountValue ?? ""));
    else setValue("");
    setReason(line.discountReason ?? "");
  }, [line, initialMode]);

  if (!line) return null;

  const numeric = Number(value);
  const validNumber = Number.isFinite(numeric) && numeric >= 0;
  const needsReason = ["percent", "fixed"].includes(mode);
  const invalid =
    (mode === "percent" && (!validNumber || numeric > 100)) ||
    (mode === "fixed" && (!validNumber || numeric > line.price)) ||
    (mode === "override" && (!validNumber || numeric <= 0)) ||
    (needsReason && !reason.trim());
  const renderNumericInput = () => (
    <div className="space-y-3">
      <LineAdjustModeButtons mode={mode} setMode={setMode} />
      {mode !== "none" && (
        <div>
          <Label htmlFor="retail-line-adjust-value">
            {mode === "percent"
              ? t("pos.discountPercent")
              : mode === "fixed"
                ? t("pos.discountPerUnit")
                : t("pos.newUnitPrice")}
          </Label>
          <NumericInput
            id="retail-line-adjust-value"
            min="0"
            step="0.01"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            data-testid="retail-line-adjust-value"
          />
        </div>
      )}
      {needsReason && (
        <div>
          <Label htmlFor="retail-line-adjust-reason">{t("pos.retailLineAdjustDialog.reasonRequired")}</Label>
          <Input
            id="retail-line-adjust-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder={t("pos.retailLineAdjustDialog.whyThisDiscountIsGiven")}
            data-testid="retail-line-adjust-reason"
          />
        </div>
      )}
    </div>
  );
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent data-testid="retail-line-adjust">
        <DialogHeader>
          <DialogTitle>{t("pos.retailLineAdjustDialog.lineDiscountPriceOverride")}</DialogTitle>
          <DialogDescription data-no-translate>
            {retailItemBrandCategory(line)} · {line.color} · {line.size} — list {money(line.price)}
          </DialogDescription>
        </DialogHeader>
        {renderNumericInput()}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {t("pos.retailLineAdjustDialog.cancel")}
          </Button>
          <Button
            disabled={invalid}
            onClick={() =>
              onApply(line, {
                priceOverride: mode === "override" ? numeric : null,
                discountType: mode === "percent" || mode === "fixed" ? mode : "none",
                discountValue: mode === "percent" || mode === "fixed" ? numeric : 0,
                discountReason: needsReason ? reason.trim() : null,
              })
            }
            data-testid="retail-line-adjust-apply"
          >
            {t("pos.retailLineAdjustDialog.apply")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function LineAdjustModeButtons({ mode, setMode }: { mode: Mode; setMode: React.Dispatch<React.SetStateAction<Mode>> }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {(
        [
          ["none", posText("pos.lineAdjust.noDiscount")],
          ["percent", posText("pos.lineAdjust.discountPercent")],
          ["fixed", posText("pos.lineAdjust.discountPerUnit")],
          ["override", posText("pos.lineAdjust.priceOverride")],
        ] as Array<[Mode, string]>
      ).map(([key, label]) => (
        <Button
          key={key}
          type="button"
          variant={mode === key ? "default" : "outline"}
          size="sm"
          onClick={() => setMode(key)}
          data-testid={`retail-line-adjust-${key}`}
        >
          {label}
        </Button>
      ))}
    </div>
  );
}

import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormNumberField, FormTextField } from "@/components/form-dialog/FormDialogFields";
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

interface LineAdjustValues {
  mode: Mode;
  value: string;
  reason: string;
}

/** What the dialog shows when it opens for a cart line. */
function lineValues(line: CartLine | null, initialMode?: Mode): LineAdjustValues {
  if (!line) return { mode: "none", value: "", reason: "" };
  const mode = initialMode ?? modeOf(line);
  const reason = line.discountReason ?? "";
  if (mode === "override")
    return { mode, value: String(line.priceOverride ?? line.promotion?.promotionPrice ?? line.price), reason };
  if (mode === "none") return { mode, value: "", reason };
  return { mode, value: String(line.discountValue ?? ""), reason };
}

const VALUE_LABEL = {
  percent: "pos.discountPercent",
  fixed: "pos.discountPerUnit",
  override: "pos.newUnitPrice",
} as const;

const isDiscount = (mode: Mode) => mode === "percent" || mode === "fixed";

/** Whether the amount fits the chosen kind of change, and a discount has its reason. */
function isAllowed({ mode, value, reason }: LineAdjustValues, line: CartLine): boolean {
  if (mode === "none") return true;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) return false;
  if (mode === "override") return amount > 0;
  return amount <= (mode === "percent" ? 100 : line.price) && Boolean(reason.trim());
}

function toAdjustment({ mode, value, reason }: LineAdjustValues): LineAdjustment {
  const amount = Number(value);
  if (mode === "percent" || mode === "fixed")
    return { priceOverride: null, discountType: mode, discountValue: amount, discountReason: reason.trim() };
  return {
    priceOverride: mode === "override" ? amount : null,
    discountType: "none",
    discountValue: 0,
    discountReason: null,
  };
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

  const form = useForm<LineAdjustValues>({ defaultValues: lineValues(line, initialMode) });
  const values = form.watch();
  const { mode } = values;

  if (!line) return null;

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      form={form}
      resetValues={() => lineValues(line, initialMode)}
      confirmDiscard={false}
      onSubmit={() => onApply(line, toAdjustment(values))}
      title={t("pos.retailLineAdjustDialog.lineDiscountPriceOverride")}
      description={
        <span data-no-translate>
          {retailItemBrandCategory(line)} · {line.color} · {line.size} — list {money(line.price)}
        </span>
      }
      cancel={{ label: t("pos.retailLineAdjustDialog.cancel") }}
      submit={{
        label: t("pos.retailLineAdjustDialog.apply"),
        disabled: !isAllowed(values, line),
        testId: "retail-line-adjust-apply",
      }}
      contentTestId="retail-line-adjust"
    >
      <LineAdjustModeButtons mode={mode} setMode={(next) => form.setValue("mode", next)} />
      {mode !== "none" && (
        <FormNumberField
          control={form.control}
          name="value"
          label={t(VALUE_LABEL[mode])}
          inputProps={{ min: "0", step: "0.01" }}
          testId="retail-line-adjust-value"
        />
      )}
      {isDiscount(mode) && (
        <FormTextField
          control={form.control}
          name="reason"
          label={t("pos.retailLineAdjustDialog.reasonRequired")}
          inputProps={{ placeholder: t("pos.retailLineAdjustDialog.whyThisDiscountIsGiven") }}
          testId="retail-line-adjust-reason"
        />
      )}
    </FormDialog>
  );
}

function LineAdjustModeButtons({ mode, setMode }: { mode: Mode; setMode: (mode: Mode) => void }) {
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

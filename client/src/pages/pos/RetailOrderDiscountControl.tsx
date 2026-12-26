import { Percent } from "lucide-react";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { money } from "./retailPosTypes";
import {
  EMPTY_RETAIL_ORDER_DISCOUNT,
  isRetailOrderDiscountReady,
  type RetailOrderDiscountDraft,
} from "./retailOrderDiscount";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

type RetailOrderDiscountControlProps = {
  value: RetailOrderDiscountDraft;
  open: boolean;
  onChange: (next: RetailOrderDiscountDraft) => void;
  onOpenChange: (next: boolean) => void;
  disabled?: boolean;
};

export function RetailOrderDiscountControl({
  value,
  open,
  onChange,
  onOpenChange,
  disabled = false,
}: RetailOrderDiscountControlProps) {
  const { t } = useModuleTranslation(posCatalog);

  return (
    <div className="rounded-lg border p-2">
      <button
        type="button"
        className="flex w-full items-center justify-between gap-2 text-sm"
        onClick={() => onOpenChange(!open)}
        disabled={disabled}
        aria-expanded={open}
        data-testid="retail-order-discount-toggle"
      >
        <span className="flex items-center gap-1.5">
          <Percent className="h-3.5 w-3.5" /> {t("pos.retailOrderDiscountControl.wholeSaleDiscount")}
        </span>
        <span className="text-muted-foreground">
          {value.type === "none" ? t("pos.none") : value.type === "percent" ? `${value.value}%` : money(value.value)}
        </span>
      </button>
      {open && <RetailOrderDiscountEditor value={value} onChange={onChange} disabled={disabled} />}
    </div>
  );
}

function RetailOrderDiscountEditor({
  value,
  onChange,
  disabled,
}: Pick<RetailOrderDiscountControlProps, "value" | "onChange" | "disabled">) {
  const { t } = useModuleTranslation(posCatalog);

  const active = value.type !== "none";
  return (
    <div className="mt-2 space-y-2">
      <div className="flex flex-wrap gap-2">
        <Select
          value={value.type}
          disabled={disabled}
          onValueChange={(type) =>
            onChange(
              type === "none"
                ? EMPTY_RETAIL_ORDER_DISCOUNT
                : { ...value, type: type as RetailOrderDiscountDraft["type"], value: 0 }
            )
          }
        >
          <SelectTrigger
            className="h-9 min-w-32 flex-1 text-sm"
            data-testid="retail-order-discount-type"
            aria-label={t("pos.retailOrderDiscountControl.orderDiscountType")}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">{t("pos.retailOrderDiscountControl.noDiscount")}</SelectItem>
            <SelectItem value="percent">{t("pos.retailOrderDiscountControl.percent")}</SelectItem>
            <SelectItem value="fixed">{t("pos.retailOrderDiscountControl.fixedAmount")}</SelectItem>
          </SelectContent>
        </Select>
        {active && (
          <NumericInput
            min="0"
            max={value.type === "percent" ? 100 : undefined}
            step="0.01"
            className="h-9 w-28"
            disabled={disabled}
            value={Number.isFinite(value.value) && value.value ? value.value : ""}
            onChange={(event) => onChange({ ...value, value: Number(event.target.value) })}
            aria-label={t("pos.retailOrderDiscountControl.orderDiscountValue")}
            data-testid="retail-order-discount-value"
          />
        )}
      </div>
      {active && (
        <>
          <Input
            className="h-9"
            placeholder={t("pos.retailOrderDiscountControl.reasonRequired")}
            aria-label={t("pos.retailOrderDiscountControl.orderDiscountReason")}
            maxLength={500}
            disabled={disabled}
            value={value.reason}
            onChange={(event) => onChange({ ...value, reason: event.target.value })}
            data-testid="retail-order-discount-reason"
          />
          {!isRetailOrderDiscountReady(value) && (
            <p className="text-xs text-muted-foreground">
              {t("pos.retailOrderDiscountControl.enterAValidDiscountAmountAnd")}
            </p>
          )}
        </>
      )}
    </div>
  );
}

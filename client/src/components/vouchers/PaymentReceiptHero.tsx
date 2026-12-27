// Extracted from ./PaymentReceiptTab.tsx
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { FormControl, FormField, FormItem } from "@/components/ui/form";
import { BookOpen } from "lucide-react";
import type { PaymentReceiptTabModel } from "./PaymentReceiptTabModel";
import type { PaymentReceiptTabValues } from "./paymentReceiptTabValues";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

export function PaymentReceiptHero({ m, tab }: { m: PaymentReceiptTabModel; tab: PaymentReceiptTabValues }) {
  const { isEditMode, voucherNumber, form, onEffectiveDateChange, effectiveDate } = tab;
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <div
      className="voucher-hero relative flex items-center gap-2 px-4 py-3 border-b border-border/50 overflow-hidden flex-wrap rounded-t-lg"
      style={{
        background: `linear-gradient(135deg, hsl(${m.accentHsl} / 0.13) 0%, hsl(${m.accentHsl} / 0.03) 55%, transparent 100%)`,
      }}
    >
      {/* Left accent stripe */}
      <div
        className="absolute start-0 top-0 bottom-0 w-[3px] rounded-ss-lg"
        style={{ backgroundColor: `hsl(${m.accentHsl})` }}
      />

      {/* Icon tile */}
      <div
        className="voucher-hero-icon flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white ms-2"
        style={{
          backgroundColor: `hsl(${m.accentHsl})`,
          boxShadow: `0 2px 8px hsl(${m.accentHsl} / 0.33), inset 0 1px 0 rgba(255,255,255,0.2)`,
        }}
      >
        <m.Icon className="h-4 w-4" />
      </div>
      {m.fxOptionalDraft && (
        <p className="text-xs text-muted-foreground px-1" data-testid="text-fx-optional-draft">
          {t("vouchers.optionalEurDraftNo")}
        </p>
      )}
      {/* Title + badges */}
      {/* min-w keeps the title readable: the row wraps the date input instead of covering it. */}
      <div className="voucher-hero-heading flex flex-col gap-0.5 flex-1 min-w-[9rem]">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="voucher-hero-title text-sm font-semibold">{m.title}</span>
          {isEditMode && (
            <Badge variant="secondary" className="text-xs" data-testid="badge-editing">
              {t("vouchers.editing")}
            </Badge>
          )}
          {voucherNumber && (
            <span className="text-xs font-mono text-muted-foreground" data-testid="text-voucher-number">
              #{voucherNumber}
            </span>
          )}
        </div>
        <span className="voucher-hero-subtitle">
          {m.isPayment ? t("vouchers.createNewPayment") : t("vouchers.recordIncomingFunds")}
        </span>
      </div>
      {/* Entry Date input */}
      <FormField
        control={form.control}
        name="voucherDate"
        render={({ field }) => (
          <FormItem className="shrink-0 space-y-0">
            <FormControl>
              <Input
                type="date"
                className="w-38 h-8 text-xs"
                value={
                  field.value instanceof Date
                    ? format(field.value, "yyyy-MM-dd")
                    : typeof field.value === "string"
                      ? field.value
                      : ""
                }
                onChange={(e) => field.onChange(e.target.value ? new Date(e.target.value + "T00:00:00") : new Date())}
                data-testid="input-date-picker"
                aria-label={t("vouchers.entryDate")}
              />
            </FormControl>
          </FormItem>
        )}
      />
      {/* Effective Date — optional, revealed on demand */}
      {onEffectiveDateChange &&
        (m.showEffectiveDate ? (
          <div className="shrink-0 flex items-center gap-1.5">
            <span className="text-xs text-muted-foreground whitespace-nowrap">{t("vouchers.eff")}</span>
            <Input
              type="date"
              className="w-38 h-8 text-xs"
              value={effectiveDate || ""}
              onChange={(e) => onEffectiveDateChange(e.target.value)}
              data-testid="input-effective-date"
              title={t("vouchers.effectiveDateOptional")}
            />
          </div>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="shrink-0 text-muted-foreground"
            onClick={() => m.setShowEffectiveDate(true)}
            data-testid="button-show-effective-date"
          >
            {t("vouchers.effectiveDate")}
          </Button>
        ))}
      {/* Mobile accounts drawer trigger — hidden on sm+ */}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="sm:hidden shrink-0"
        onClick={() => m.setSheetOpen(true)}
        data-testid="button-open-accounts-drawer"
      >
        <BookOpen className="h-4 w-4 me-1.5" />
        {t("vouchers.accounts")}
        {m.activeTargetLabel && (
          <span className="ms-1.5 text-xs text-muted-foreground font-normal">— {m.activeTargetLabel}</span>
        )}
      </Button>
    </div>
  );
}

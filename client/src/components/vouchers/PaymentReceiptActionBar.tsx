// Extracted from ./PaymentReceiptTab.tsx
import { VoucherActionBar, VoucherOptionalSwitch } from "@/pages/vouchers/VoucherActionBar";
import { FormField } from "@/components/ui/form";
import { cn } from "@/lib/utils";
import { PaymentReceiptHeaderActions } from "@/components/vouchers/PaymentReceiptHeaderActions";
import type { usePaymentReceiptTabModel } from "./PaymentReceiptTabModel";
import { type PaymentReceiptTabProps } from "./PaymentReceiptHero";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

export function PaymentReceiptActionBar({
  isEditMode,
  isPending,
  m,
  total,
  form,
  handlePrint,
  handleExportVoucher,
}: {
  isEditMode: boolean;
  isPending: boolean;
  m: ReturnType<typeof usePaymentReceiptTabModel>;
  total: number;
  form: PaymentReceiptTabProps["form"];
  handlePrint: () => void;
  handleExportVoucher: ((detailed: boolean) => void) | undefined;
}) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <VoucherActionBar
      isEditing={!!isEditMode}
      saving={isPending}
      disabled={m.saveDisabled}
      hint={m.saveHint ? <span data-testid="text-save-hint">{m.saveHint}</span> : null}
      saveTestId="button-save-voucher"
      data-testid="payment-receipt-actions"
      className="mt-0"
      summary={
        <div className="flex items-center gap-5">
          <LinesSection m={m} />
          <div className="flex flex-col">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {t("vouchers.total")}
            </span>
            <span
              className={cn(
                "text-xl font-bold font-mono tabular-nums leading-tight",
                total === 0 && "text-muted-foreground"
              )}
              style={total > 0 ? { color: m.accentColor } : undefined}
              data-testid="text-total-amount"
            >
              {m.totalLabel}
            </span>
          </div>
        </div>
      }
      phoneSummary={`${m.validEntryCount} ${m.validEntryCount === 1 ? "line" : "lines"} · ${m.totalLabel}`}
      optional={
        <FormField
          control={form.control}
          name="optional"
          render={({ field }) => (
            <VoucherOptionalSwitch
              checked={m.isFxPayment && !m.directEurPayment ? false : field.value}
              disabled={m.isFxPayment && !m.directEurPayment}
              onCheckedChange={field.onChange}
              data-testid="checkbox-optional"
            />
          )}
        />
      }
      secondary={
        <PaymentReceiptHeaderActions
          canPrint={m.canPrint}
          canExport={m.canExport}
          hasExport={m.hasExport}
          printDisabledReason={m.printDisabledReason}
          handlePrint={handlePrint}
          handleExportVoucher={handleExportVoucher}
        />
      }
    />
  );
}

function LinesSection({ m }: { m: ReturnType<typeof usePaymentReceiptTabModel> }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <div className="flex flex-col">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {t("vouchers.lines")}
      </span>
      <span className="text-sm font-semibold font-mono tabular-nums">{m.validEntryCount}</span>
    </div>
  );
}

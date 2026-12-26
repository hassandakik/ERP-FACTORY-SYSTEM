import { confirmAction } from "@/components/ConfirmHost";
// Extracted from ./UnifiedRentalAccounting.tsx
import { Button } from "@/components/ui/button";
import { name } from "./useUnifiedRentalAccountingState";
import type { Expense } from "@/pages/unified-rental/useUnifiedRentalAccountingStateTypes";
import type { useUnifiedRentalAccountingData } from "./useUnifiedRentalAccountingData";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { unifiedRentalCatalog } from "@/i18n/catalog/unified-rental";

export function UnifiedRentalExpenseRow({
  e,
  voucherLink,
  voidLink,
  asOf,
}: {
  e: Expense;
  voucherLink: (n: number) => string;
  voidLink: ReturnType<typeof useUnifiedRentalAccountingData>["voidLink"];
  asOf: string;
}) {
  const { t, tNode } = useModuleTranslation(unifiedRentalCatalog);
  return (
    <div className="border-b py-2 flex flex-wrap items-center gap-3 text-sm">
      <span>{name(e.category)}</span>
      <a href={voucherLink(e.voucherId)} className="underline">
        {e.voucherNumber || "#" + e.voucherId}
      </a>
      <span className="tabular-nums">{e.amountUsd} USD</span>
      {e.sourceStatus !== "active" && (
        <span className="text-destructive text-xs">
          {tNode("unified-rental.sourceVoucherExcludedFrom", { sourceStatus: e.sourceStatus })}
        </span>
      )}
      {e.note && <span className="text-muted-foreground">{e.note}</span>}
      <Button
        size="sm"
        variant="outline"
        disabled={voidLink.isPending || !!asOf}
        onClick={() =>
          void confirmAction({
            title: t("unified-rental.removeRentalExpenseLink"),
            description: t("unified-rental.thePaymentVoucherStays"),
            confirmText: t("unified-rental.removeLink"),
            tone: "destructive",
            details: [
              { label: t("unified-rental.allocation"), value: e.id },
              { label: t("unified-rental.voucher2"), value: e.voucherNumber || "#" + e.voucherId },
              { label: "USD", value: String(e.amountUsd) },
            ],
          }).then((ok) => {
            if (ok) voidLink.mutate(e.id);
          })
        }
      >
        {t("unified-rental.removeLink")}
      </Button>
    </div>
  );
}

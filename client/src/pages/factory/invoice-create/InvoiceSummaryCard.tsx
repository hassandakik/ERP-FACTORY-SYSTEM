import { Calculator } from "lucide-react";
import { Card } from "@/components/ui/card";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";
import { InvoiceSectionTitle } from "./InvoiceSectionTitle";

const UP_TO_CENTS = { minimumFractionDigits: 0, maximumFractionDigits: 2 };

function SummaryRow({ label, amount, testId }: { label: string; amount: number; testId: string }) {
  return (
    <div className="flex items-center justify-between gap-2 text-sm">
      <span>{label}</span>
      <span className="font-mono" data-testid={testId}>
        {formatNumber(amount, UP_TO_CENTS)}
      </span>
    </div>
  );
}

/** Totals of the invoice being created. */
export function InvoiceSummaryCard({
  subtotal,
  freight,
  otherCharges,
  grandTotal,
  baleCount,
}: {
  subtotal: number;
  freight: number;
  otherCharges: number;
  grandTotal: number;
  baleCount: number;
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <Card className="p-4 space-y-2">
      <InvoiceSectionTitle icon={Calculator}>{t("factory-sales.invoiceSummary")}</InvoiceSectionTitle>
      <SummaryRow label={t("factory-sales.subtotal")} amount={subtotal} testId="text-summary-subtotal" />
      <SummaryRow label={t("factory-sales.freight")} amount={freight} testId="text-summary-freight" />
      <SummaryRow label={t("factory-sales.otherCharges")} amount={otherCharges} testId="text-summary-other" />
      <div className="border-t pt-2 flex items-center justify-between gap-2">
        <span className="font-semibold">{t("factory-sales.grandTotal")}</span>
        <span className="text-xl font-bold tabular-nums text-primary" data-testid="text-grand-total">
          {formatNumber(grandTotal, UP_TO_CENTS)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
        <span>{t("factory-sales.totalBales")}</span>
        <span data-testid="text-total-bales">{baleCount}</span>
      </div>
    </Card>
  );
}

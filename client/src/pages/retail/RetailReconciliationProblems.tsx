import { formatDateTime } from "@/lib/format/dates";
// Extracted from ./RetailFinancialPanel.tsx
import { useDisplayUsdNumberFormatter } from "@/hooks/use-display-usd-formatter";
import { AlertTriangle } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

export interface ReconciliationRow {
  sale_id: number;
  status: string;
  totalAmount: number;
  payments: number;
  refunds: number;
  accounting_voucher_id: number | null;
  paymentMismatch: boolean;
  accountingMissing: boolean;
  created_at: string;
}

export function RetailReconciliationProblems({ problems }: { problems: ReconciliationRow[] }) {
  const formatDisplayUsd = useDisplayUsdNumberFormatter(false);
  const { tNode, t } = useModuleTranslation(retailCatalog);
  return (
    <div className="max-h-64 space-y-2 overflow-y-auto">
      {problems.slice(0, 50).map((row) => (
        <div key={row.sale_id} className="rounded-md border border-destructive/30 p-2 text-sm">
          <div className="flex items-center justify-between gap-2">
            <strong className="flex items-center gap-1">
              <AlertTriangle className="h-4 w-4 text-destructive" />{" "}
              {tNode("retail.retailFinancialPanel.sale", { sale_id: row.sale_id })}
            </strong>
            <span>{formatDateTime(row.created_at)}</span>
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            {tNode("retail.retailFinancialPanel.salePaidRefunds", {
              totalAmount: formatDisplayUsd(row.totalAmount, 2),
              payments: formatDisplayUsd(row.payments, 2),
              refunds: formatDisplayUsd(row.refunds, 2),
            })}
            {row.accountingMissing ? ` ${t("retail.accountingMissing")}` : ""}
            {row.paymentMismatch ? ` ${t("retail.paymentMismatch")}` : ""}
          </div>
        </div>
      ))}
    </div>
  );
}

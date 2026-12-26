import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog } from "@/i18n/catalog/factory-suppliers";
// Extracted from ./SupplierStatementRows.tsx: summary cards over the whole date-toolbar ledger.
export function SupplierStatementSummaryCards({
  totalPurchases,
  totalPayments,
  purchasesQty,
  txCount,
  balance,
}: {
  totalPurchases: string;
  totalPayments: string;
  purchasesQty: number;
  txCount: number;
  balance: string;
}) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
      <div className="rounded-lg border bg-muted/30 px-3 py-2">
        <p className="text-xs text-muted-foreground mb-1">{t("factory-suppliers.totalPurchases")}</p>
        <p className="font-mono font-semibold text-sm" data-testid="text-supplier-ledger-total-purchases">
          {totalPurchases}
        </p>
      </div>
      <div className="rounded-lg border bg-muted/30 px-3 py-2">
        <p className="text-xs text-muted-foreground mb-1">{t("factory-suppliers.totalPayments")}</p>
        <p
          className="font-mono font-semibold text-sm text-success-soft-foreground"
          data-testid="text-supplier-ledger-total-payments"
        >
          {totalPayments}
        </p>
      </div>
      <div className="rounded-lg border bg-muted/30 px-3 py-2">
        <p className="text-xs text-muted-foreground mb-1">{t("factory-suppliers.purchasesQty")}</p>
        <p className="font-semibold text-sm">{purchasesQty}</p>
      </div>
      <div className="rounded-lg border bg-muted/30 px-3 py-2">
        <p className="text-xs text-muted-foreground mb-1">{t("factory-suppliers.transactions")}</p>
        <p className="font-semibold text-sm">{txCount}</p>
      </div>
      <div className="rounded-lg border bg-muted/30 px-3 py-2">
        <p className="text-xs text-muted-foreground mb-1">{t("factory-suppliers.balance")}</p>
        <p className="font-mono font-semibold text-sm tabular-nums" data-testid="text-supplier-ledger-balance">
          {balance}
        </p>
      </div>
    </div>
  );
}

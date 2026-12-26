// Extracted from ./StockItemDetailsDialogView.tsx
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, LoadingState } from "@/components/ui/page-state";
import { TabsContent } from "@/components/ui/tabs";
import { formatNumber } from "@/lib/formatNumber";
import { useModePrefix } from "@/contexts/AppModeContext";
import { ExternalLink } from "lucide-react";
import { useStockItemDetailsDialogViewState } from "./useStockItemDetailsDialogViewState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";

export function StockItemDetailsDialogViewTabsContent({
  loadingTransactions,
  navigate,
  transactions,
}: Pick<ReturnType<typeof useStockItemDetailsDialogViewState>, "loadingTransactions" | "navigate" | "transactions">) {
  const { t, tNode } = useModuleTranslation(stockItemsCatalog);
  const modePrefix = useModePrefix();
  return (
    <TabsContent value="transactions" className="space-y-4 mt-4">
      <h3 className="text-lg font-semibold mb-4" data-testid="tab-transactions">
        {t("stock-items.voucherHistory")}
      </h3>
      {loadingTransactions ? (
        <LoadingState className="py-8" />
      ) : transactions.length === 0 ? (
        <EmptyState title={t("stock-items.noTransactionsFound")} className="py-8" />
      ) : (
        <div className="space-y-2 max-h-[400px] overflow-y-auto max-sm:max-h-none max-sm:overflow-visible">
          {transactions.map((transaction, index) => (
            <Card key={`${transaction.voucherId}-${index}`} className="p-3">
              <div className="flex items-center justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <p className="text-sm font-mono font-medium">{transaction.voucherNumber}</p>
                    <span className="text-xs bg-muted px-2 py-1 rounded-sm">{transaction.voucherType}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">{transaction.voucherDate}</p>
                  <p className="text-sm mt-1">
                    {tNode("stock-items.qty", {
                      value: formatNumber(parseFloat(transaction.quantityIn) - parseFloat(transaction.quantityOut)),
                      rate: formatNumber(parseFloat(transaction.rate)),
                    })}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    aria-label={t("stock-items.openVoucher")}
                    size="sm"
                    variant="ghost"
                    onClick={() => navigate(`${modePrefix}/voucher-detail/${transaction.voucherId}`)}
                    data-testid={`button-view-voucher-${transaction.voucherId}`}
                  >
                    <ExternalLink className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </TabsContent>
  );
}

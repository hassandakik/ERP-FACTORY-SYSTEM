import { formatDate } from "@/lib/format/dates";
// Extracted from ./RetailSalesHistory.tsx
import { UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SearchField } from "@/components/ui/search-field";
import { ViewUsdNumber } from "@/components/ViewUsd";
import { useRetailSalesHistoryState } from "./useRetailSalesHistoryState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

export function CustomerPurchaseHistory({ state }: { state: ReturnType<typeof useRetailSalesHistoryState> }) {
  const { t } = useHistoryLabels();
  const { customer, setCustomer, customerTerm, setCustomerTerm, customersQuery } = state;
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg">
          <UserRound className="h-5 w-5" /> {t("retail.retailSalesHistory.customer")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {customer ? (
          <div className="flex items-center gap-2 rounded-lg border bg-muted/30 p-2 text-sm" data-no-translate>
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{customer.legalName}</div>
              <div className="text-xs text-muted-foreground">
                {customer.code}
                {customer.phone ? ` · ${customer.phone}` : ""}
              </div>
            </div>
            <Button size="sm" variant="ghost" onClick={() => setCustomer(null)}>
              Clear
            </Button>
          </div>
        ) : (
          <>
            <SearchField
              value={customerTerm}
              onValueChange={setCustomerTerm}
              placeholder={t("retail.retailSalesHistory.searchCustomerByNamePhoneOr")}
              data-testid="retail-history-customer-search"
            />
            <div className="space-y-1">
              {(customersQuery.data ?? []).map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  className="flex w-full items-center justify-between rounded-sm border px-2 py-1.5 text-start text-sm hover:bg-muted/50"
                  onClick={() => setCustomer(entry)}
                  data-no-translate
                >
                  <span className="truncate">{entry.legalName}</span>
                  <span className="ms-2 text-xs text-muted-foreground">{entry.code}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {renderPurchaseTotals(state, t)}
      </CardContent>
    </Card>
  );
}

function renderPurchaseTotals(
  state: ReturnType<typeof useRetailSalesHistoryState>,
  t: ReturnType<typeof useHistoryLabels>["t"]
) {
  const { customerHistoryQuery } = state;
  return (
    <>
      {customerHistoryQuery.data && (
        <div className="mt-2 space-y-2">
          <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            <div className="rounded-sm border p-2">
              <div className="text-muted-foreground">{t("retail.retailSalesHistory.purchases")}</div>
              <strong>{customerHistoryQuery.data.summary.saleCount}</strong>
            </div>
            <div className="rounded-sm border p-2">
              <div className="text-muted-foreground">{t("retail.retailSalesHistory.totalSpent")}</div>
              <strong>
                <ViewUsdNumber value={customerHistoryQuery.data.summary.totalSpent} />
              </strong>
            </div>
            <div className="rounded-sm border p-2">
              <div className="text-muted-foreground">{t("retail.retailSalesHistory.refunded")}</div>
              <strong>
                <ViewUsdNumber value={customerHistoryQuery.data.summary.totalRefunded} />
              </strong>
            </div>
            <div className="rounded-sm border p-2">
              <div className="text-muted-foreground">{t("retail.retailSalesHistory.lastPurchase")}</div>
              <strong>
                {customerHistoryQuery.data.summary.lastPurchaseAt
                  ? formatDate(customerHistoryQuery.data.summary.lastPurchaseAt)
                  : "—"}
              </strong>
            </div>
          </div>
          {customerHistoryQuery.data.returns.length > 0 && (
            <div className="space-y-1 rounded-sm border p-2 text-xs">
              <div className="font-medium">{t("retail.retailSalesHistory.returns")}</div>
              {customerHistoryQuery.data.returns.map((entry) => (
                <div key={entry.id} className="flex justify-between gap-2" data-no-translate>
                  <span>
                    Sale #{entry.saleId} · {entry.items.length} item(s)
                  </span>
                  <span>
                    -<ViewUsdNumber value={entry.refundAmount} />
                  </span>
                </div>
              ))}
            </div>
          )}
          {customerHistoryQuery.data.exchanges.length > 0 && (
            <div className="space-y-1 rounded-sm border p-2 text-xs">
              <div className="font-medium">{t("retail.retailSalesHistory.exchanges")}</div>
              {customerHistoryQuery.data.exchanges.map((entry) => (
                <div key={entry.id} className="flex justify-between gap-2" data-no-translate>
                  <span>
                    Sale #{entry.originalSaleId} → #{entry.newSaleId}
                  </span>
                  <span>
                    <ViewUsdNumber value={entry.refundValue} />
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}
function useHistoryLabels() {
  return useModuleTranslation(retailCatalog);
}

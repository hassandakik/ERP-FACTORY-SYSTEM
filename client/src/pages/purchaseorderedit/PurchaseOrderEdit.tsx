import { ErrorText } from "@/components/error-help/ErrorText";
import { OrderActions, FreightCreditor } from "./linkedOrderControls";
import { OrderLinePanel, OrderChargePanel, LinkedAdjustmentEvidence } from "./PurchaseOrderEditPanels";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from "@/components/ui/card";
import { ArrowLeft, Loader2, Search, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/PageHeader";
import { usePurchaseOrderEditState } from "./usePurchaseOrderEditState";
import { PurchaseOrderEditContent } from "./PurchaseOrderEditContent";
import { OrderItemSearchResults } from "./OrderItemSearchResults";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { purchaseordereditCatalog } from "@/i18n/catalog/purchaseorderedit";

/** Says why the order did not load. */
function PurchaseOrderLoadError({
  model,
}: {
  model: Pick<ReturnType<typeof usePurchaseOrderEditState>, "error" | "navigate">;
}) {
  const { tNode, t } = useModuleTranslation(purchaseordereditCatalog);
  return (
    <Card>
      <CardContent className="pt-6">
        <ErrorText className="text-destructive">
          {tNode("purchaseorderedit.failedToLoadPurchase", { message: model.error?.message })}
        </ErrorText>
        <Button variant="outline" onClick={() => model.navigate("/daybook")} className="mt-4">
          <ArrowLeft className="h-4 w-4 me-2 rtl:-scale-x-100" />
          {t("purchaseorderedit.backToDaybook")}
        </Button>
      </CardContent>
    </Card>
  );
}

export default function PurchaseOrderEdit() {
  const { t, tNode } = useModuleTranslation(purchaseordereditCatalog);
  const model = usePurchaseOrderEditState();

  if (model.isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (model.error || !model.po) {
    return (
      <div className="p-6">
        <PurchaseOrderLoadError model={model} />
      </div>
    );
  }

  const linked = model.po.linkedEdit;
  const renderOrderActions = () => (
    <CardFooter className="flex flex-col-reverse sm:flex-row justify-between gap-2 flex-wrap">
      {!linked && (
        <Button
          variant="outline"
          onClick={() => model.syncParentJvMutation.mutate()}
          disabled={model.syncParentJvMutation.isPending}
          data-testid="button-sync-parent-jv"
        >
          {model.syncParentJvMutation.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin me-2" />
          ) : (
            <RefreshCw className="h-4 w-4 me-2" />
          )}
          {t("purchaseorderedit.syncPoParentJv")}
        </Button>
      )}
      <OrderActions model={model} />
    </CardFooter>
  );
  return (
    <div className="space-y-6 sm:p-6">
      <PageHeader
        title={t("purchaseorderedit.editPurchaseOrder")}
        onBack={model.handleBack}
        meta={
          <span className="wrap-break-word">
            {tNode("purchaseorderedit.container", {
              supplierName: model.po.supplierName,
              supplierCode: model.po.supplierCode,
              containerNumber: model.po.containerNumber,
            })}
          </span>
        }
      />
      <div className="flex flex-col sm:flex-row gap-4 relative" ref={model.containerRef}>
        <Card className={`flex-1 transition-all ${model.showItemSidebar ? "sm:me-[340px]" : ""}`}>
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              <span>{t("purchaseorderedit.poDetails")}</span>
              <Badge variant={model.po.status === "Closed" ? "secondary" : "default"}>{model.po.status}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <CurrencyNote po={model.po} />
            {linked && (
              <p className="text-sm text-muted-foreground">
                {tNode("purchaseorderedit.savingQuantitiesRatesAnd", {
                  value: !linked.editable ? ` ${t("purchaseorderedit.thisPoIsClosed")}` : "",
                })}
              </p>
            )}
            <fieldset disabled={!!linked}>
              <PurchaseOrderEditContent
                currency={model.currency}
                isFetchingNextPo={model.isFetchingNextPo}
                isNew={model.isNew}
                po={model.po}
                poNumber={model.poNumber}
                refetchNextPo={model.refetchNextPo}
                setCurrency={model.setCurrency}
                setPoNumber={model.setPoNumber}
                setStatus={model.setStatus}
                status={model.status}
              />
            </fieldset>

            <OrderLinePanel model={model} />
            <OrderChargePanel model={model} />
            <FreightCreditor model={model} />
            <LinkedAdjustmentEvidence model={model} />
          </CardContent>
          {renderOrderActions()}
        </Card>
        {model.showItemSidebar && (
          <Card
            className="w-full sm:w-80 shrink-0 sm:absolute sm:end-0 z-10"
            style={{ top: `${model.sidebarTop}px` }}
            ref={model.sidebarRef}
          >
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <Search className="h-4 w-4" />
                {t("purchaseorderedit.searchItems")}
              </CardTitle>
            </CardHeader>
            <OrderItemSearchResults
              {...{
                filteredStockItems: model.filteredStockItems,
                highlightedIndex: model.highlightedIndex,
                handleSelectItem: model.handleSelectItem,
              }}
            />
          </Card>
        )}
      </div>
    </div>
  );
}

function CurrencyNote({ po }: { po: NonNullable<ReturnType<typeof usePurchaseOrderEditState>["po"]> }) {
  const { t, tNode } = useModuleTranslation(purchaseordereditCatalog);
  if (po.currency !== "ZMW") return null;
  return (
    <p className="text-sm text-muted-foreground rounded-md border p-3">
      {tNode("purchaseorderedit.originalPurchasePricesAnd", {
        value: po.historicalExchangeRate
          ? t("purchaseorderedit.kPerUsd", { historicalExchangeRate: String(po.historicalExchangeRate) })
          : t("purchaseorderedit.anUnresolvedRate"),
        value2: po.historicalRateDate
          ? ` ${t("purchaseorderedit.asOf", { historicalRateDate: String(po.historicalRateDate) })}`
          : "",
      })}
    </p>
  );
}

import { ErrorText } from "@/components/error-help/ErrorText";
import { OrderActions, FreightCreditor } from "./linkedOrderControls";
import { OrderLinePanel, OrderChargePanel, LinkedAdjustmentEvidence } from "./PurchaseOrderEditPanels";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { ArrowLeft, Loader2, Search, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { OrderEditorNavigation } from "./components/OrderEditorNavigation";
import { PageHeader } from "@/components/PageHeader";
import { usePurchaseOrderEditState } from "./usePurchaseOrderEditState";
import { PurchaseOrderEditContent } from "./PurchaseOrderEditContent";
import { OrderItemSearchResults } from "./OrderItemSearchResults";
import { useBackToParent } from "@/hooks/use-back-to-parent";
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
  const handleBack = useBackToParent();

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
  return (
    <div className="space-y-4 p-2 sm:p-4 xl:p-6">
      <PageHeader
        title={t("purchaseorderedit.editPurchaseOrder")}
        onBack={handleBack}
        meta={
          <span className="wrap-break-word">
            {tNode("purchaseorderedit.container", {
              supplierName: model.po.supplierName,
              supplierCode: model.po.supplierCode,
              containerNumber: model.po.containerNumber,
            })}
          </span>
        }
      >
        <Badge variant={model.status === "Closed" ? "secondary" : "default"}>
          {model.status === "Open" ? t("purchaseorderedit.open") : t("purchaseorderedit.closed")}
        </Badge>
      </PageHeader>
      <OrderEditorNavigation linked={!!linked} />
      <div className="flex flex-col gap-4 relative" ref={model.containerRef}>
        <div className={`min-w-0 flex-1 space-y-4 transition-all ${model.showItemSidebar ? "lg:me-[340px]" : ""}`}>
          <CurrencyNote po={model.po} />
          <fieldset id="po-edit-details" className="min-w-0 scroll-mt-20" disabled={!!linked}>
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

          <section id="po-edit-items" className="scroll-mt-20">
            <OrderLinePanel model={model} />
          </section>
          <section id="po-edit-charges" className="scroll-mt-20">
            <OrderChargePanel model={model} />
          </section>
          <LinkedOrderPanel model={model} />
          <OrderEditorFooter model={model} />
        </div>
        <ItemSearchPanel model={model} />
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

type Model = ReturnType<typeof usePurchaseOrderEditState>;
function LinkedOrderPanel({ model }: { model: Model }) {
  const { t, tNode } = useModuleTranslation(purchaseordereditCatalog);
  const linked = model.po?.linkedEdit;
  if (!linked) return null;
  return (
    <section id="po-edit-linked" className="scroll-mt-20 space-y-3">
      {linked && (
        <div className="rounded-lg border bg-card p-3 text-sm text-muted-foreground">
          <p className="font-medium text-foreground mb-1">{t("purchaseorderedit.linkedCompanies")}</p>
          <p className="text-sm text-muted-foreground">
            {tNode("purchaseorderedit.savingQuantitiesRatesAnd", {
              value: !linked.editable ? ` ${t("purchaseorderedit.thisPoIsClosed")}` : "",
            })}
          </p>
        </div>
      )}
      <FreightCreditor model={model} />
      <LinkedAdjustmentEvidence model={model} />
    </section>
  );
}
function ItemSearchPanel({ model }: { model: Model }) {
  const { t } = useModuleTranslation(purchaseordereditCatalog);
  if (!model.showItemSidebar) return null;
  return (
    <Card
      className="fixed inset-x-2 bottom-2 max-h-[45dvh] overflow-auto lg:max-h-none lg:overflow-visible lg:inset-x-auto lg:bottom-auto lg:w-80 lg:absolute lg:end-0 lg:top-[var(--po-item-top)] z-50"
      style={{ "--po-item-top": `${model.sidebarTop}px` } as React.CSSProperties}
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
  );
}
function OrderEditorFooter({ model }: { model: Model }) {
  const { t } = useModuleTranslation(purchaseordereditCatalog);
  const linked = model.po?.linkedEdit;
  return (
    <div className="sticky bottom-0 z-40 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-background/95 p-3 shadow-lg backdrop-blur">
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
    </div>
  );
}

// Extracted from ./BarcodeAdminDialogs.tsx
import { Input } from "@/components/ui/input";
import type { useBarcodeLookupModel } from "./useBarcodeLookupModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { barcodelookupCatalog } from "@/i18n/catalog/barcodelookup";
import { FormDialog } from "@/components/form-dialog/FormDialog";

export type BarcodeLookupModel = ReturnType<typeof useBarcodeLookupModel>;

export function ChangeLinkedProductDialog({
  model,
  referenceNumber,
}: {
  model: { model: BarcodeLookupModel }["model"];
  referenceNumber: string | undefined;
}) {
  const { t, tNode } = useModuleTranslation(barcodelookupCatalog);
  return (
    <FormDialog
      open={model.showChangeProductDialog}
      onOpenChange={(open) => {
        model.setShowChangeProductDialog(open);
        if (!open) {
          model.setSelectedNewProductId(null);
          model.setChangeProductSearch("");
        }
      }}
      contentClassName="max-w-lg"
      bodyClassName="gap-3"
      form={model.changeProductForm}
      title={t("barcodelookup.changeLinkedBale")}
      description={tNode("barcodelookup.selectNewProductLink", {
        referenceNumber: <span className="font-mono font-semibold">{referenceNumber}</span>,
      })}
      resetValues={() => model.changeProductForm.getValues()}
      onSubmit={async () => {
        if (!referenceNumber || !model.selectedNewProductId) return;
        await model.changeProductMutation.mutateAsync({
          refNum: referenceNumber,
          newProductId: model.selectedNewProductId,
        });
      }}
      submit={{
        label: t("barcodelookup.confirmChange"),
        pendingLabel: t("barcodelookup.savingLabel"),
        disabled: !model.selectedNewProductId,
        testId: "button-confirm-change-product",
      }}
      cancel={{ label: t("barcodelookup.cancel") }}
      pending={model.changeProductMutation.isPending}
      submitKey="none"
      confirmDiscard={false}
      otherErrors="caller"
    >
      <Input
        placeholder={t("barcodelookup.searchNameArticle")}
        value={model.changeProductSearch}
        onChange={(event) => model.setChangeProductSearch(event.target.value)}
        data-testid="input-change-product-search"
      />
      <div className="border rounded-md max-h-64 overflow-y-auto">
        {model.filteredBaleProducts.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-6">{t("barcodelookup.noProductsFound")}</p>
        ) : (
          model.filteredBaleProducts.map((product) => (
            <button
              key={product.id}
              type="button"
              className={`w-full text-start px-3 py-2 text-sm hover-elevate ${model.selectedNewProductId === product.id ? "bg-muted font-semibold" : ""}`}
              onClick={() => model.setSelectedNewProductId(product.id)}
              data-testid={`item-product-${product.id}`}
            >
              <span className="font-medium">{product.name}</span>
              {product.articleCode && (
                <span className="ms-2 text-muted-foreground font-mono text-xs">{product.articleCode}</span>
              )}
              <span className="ms-2 text-muted-foreground font-mono text-xs">{product.code}</span>
            </button>
          ))
        )}
      </div>
    </FormDialog>
  );
}

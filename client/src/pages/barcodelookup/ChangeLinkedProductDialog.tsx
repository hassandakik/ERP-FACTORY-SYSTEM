// Extracted from ./BarcodeAdminDialogs.tsx
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { useBarcodeLookupModel } from "./useBarcodeLookupModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { barcodelookupCatalog } from "@/i18n/catalog/barcodelookup";

export type BarcodeLookupModel = ReturnType<typeof useBarcodeLookupModel>;

export function ChangeLinkedProductDialog({
  model,
  referenceNumber,
}: {
  model: { model: BarcodeLookupModel }["model"];
  referenceNumber: string | undefined;
}) {
  const { t } = useModuleTranslation(barcodelookupCatalog);
  return (
    <Dialog
      open={model.showChangeProductDialog}
      onOpenChange={(open) => {
        model.setShowChangeProductDialog(open);
        if (!open) {
          model.setSelectedNewProductId(null);
          model.setChangeProductSearch("");
        }
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("barcodelookup.changeLinkedBale")}</DialogTitle>
          <SelectNewProductLinkDialog referenceNumber={referenceNumber} />
        </DialogHeader>
        <div className="space-y-3">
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
        </div>
        <DialogFooter className="gap-2 flex-wrap">
          <Button
            variant="outline"
            onClick={() => model.setShowChangeProductDialog(false)}
            disabled={model.changeProductMutation.isPending}
          >
            {t("barcodelookup.cancel")}
          </Button>
          <Button
            disabled={!model.selectedNewProductId || model.changeProductMutation.isPending}
            onClick={() => {
              if (referenceNumber && model.selectedNewProductId) {
                model.changeProductMutation.mutate({
                  refNum: referenceNumber,
                  newProductId: model.selectedNewProductId,
                });
              }
            }}
            data-testid="button-confirm-change-product"
          >
            {model.changeProductMutation.isPending ? t("barcodelookup.savingLabel") : t("barcodelookup.confirmChange")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SelectNewProductLinkDialog({ referenceNumber }: { referenceNumber: string | undefined }) {
  const { tNode } = useModuleTranslation(barcodelookupCatalog);
  return (
    <DialogDescription>
      {tNode("barcodelookup.selectNewProductLink", {
        referenceNumber: <span className="font-mono font-semibold">{referenceNumber}</span>,
      })}
    </DialogDescription>
  );
}

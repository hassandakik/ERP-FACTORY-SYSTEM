// Extracted from ./BarcodeAdminDialogs.tsx
import { AlertTriangle, ArrowLeftRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type BarcodeLookupModel } from "./ChangeLinkedProductDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { barcodelookupCatalog } from "@/i18n/catalog/barcodelookup";
import { FormDialog } from "@/components/form-dialog/FormDialog";

export function SwapBaleDialog({
  model,
  referenceNumber,
}: {
  model: { model: BarcodeLookupModel }["model"];
  referenceNumber: string | undefined;
}) {
  const { t, tNode } = useModuleTranslation(barcodelookupCatalog);
  return (
    <FormDialog
      open={model.showSwapDialog}
      onOpenChange={(open) => {
        if (!open) {
          model.setShowSwapDialog(false);
          model.setSwapRef("");
          model.setSwapPreview(null);
        }
      }}
      contentClassName="max-w-md"
      contentTestId="dialog-swap-bale"
      form={model.swapForm}
      title={
        <span className="flex items-center gap-2">
          <ArrowLeftRight className="h-5 w-5 text-warning-soft-foreground" />
          {t("barcodelookup.swapBale")}
        </span>
      }
      description={tNode("barcodelookup.replaceAnotherStock", {
        referenceNumber: <span className="font-mono font-semibold">{referenceNumber}</span>,
      })}
      resetValues={() => model.swapForm.getValues()}
      onSubmit={async () => {
        if (!referenceNumber || !model.swapPreview) return;
        await model.swapMutation.mutateAsync({
          currentBaleRef: referenceNumber,
          replacementBaleRef: model.swapPreview.referenceNumber,
        });
      }}
      submit={{
        label: t("barcodelookup.confirmSwap"),
        pendingLabel: t("barcodelookup.swapping"),
        disabled: model.swapPreview?.status !== "IN_STOCK",
        testId: "button-confirm-swap",
      }}
      cancel={{ label: t("barcodelookup.cancel"), testId: "button-cancel-swap" }}
      pending={model.swapMutation.isPending}
      submitKey="none"
      confirmDiscard={false}
      otherErrors="caller"
    >
      <div className="space-y-1.5">
        <p className="text-sm font-medium">{t("barcodelookup.replacementBaleReference")}</p>
        <div className="flex gap-2">
          <Input
            placeholder={t("barcodelookup.eGRef200012")}
            value={model.swapRef}
            onChange={(event) => {
              model.setSwapRef(event.target.value);
              model.setSwapPreview(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && model.swapRef.trim()) model.swapPreviewMutation.mutate(model.swapRef);
            }}
            data-testid="input-swap-ref"
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!model.swapRef.trim() || model.swapPreviewMutation.isPending}
            onClick={() => model.swapPreviewMutation.mutate(model.swapRef)}
            data-testid="button-lookup-swap-ref"
          >
            {model.swapPreviewMutation.isPending ? t("barcodelookup.looking") : t("barcodelookup.lookUp")}
          </Button>
        </div>
      </div>

      {model.swapPreview && (
        <div className="rounded-md border p-3 space-y-2 text-sm">
          <p className="font-medium text-muted-foreground text-xs uppercase tracking-wide">
            {t("barcodelookup.replacementBale")}
          </p>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
            <div>
              <p className="text-xs text-muted-foreground">{t("barcodelookup.reference")}</p>
              <p className="font-mono font-semibold">{model.swapPreview.referenceNumber}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t("barcodelookup.status")}</p>
              <p>
                {model.swapPreview.status === "IN_STOCK" ? (
                  <span className="text-success-soft-foreground font-medium">{t("barcodelookup.stock")}</span>
                ) : (
                  <span className="text-destructive font-medium">{model.swapPreview.status}</span>
                )}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t("barcodelookup.product")}</p>
              <p>{model.swapPreview.productName ?? "—"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t("barcodelookup.weight")}</p>
              <p>{model.swapPreview.weightKg} KG</p>
            </div>
            {model.swapPreview.articleCode && (
              <div>
                <p className="text-xs text-muted-foreground">{t("barcodelookup.articleCode")}</p>
                <p className="font-mono">{model.swapPreview.articleCode}</p>
              </div>
            )}
          </div>
          {model.swapPreview.status !== "IN_STOCK" && (
            <div className="flex items-start gap-2 p-2 rounded-md bg-destructive/10 text-destructive text-xs">
              <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
              <p>{t("barcodelookup.baleNotStockOnly")}</p>
            </div>
          )}
        </div>
      )}
      <p className="text-xs text-muted-foreground">{t("barcodelookup.priceUsedOrder")}</p>
    </FormDialog>
  );
}

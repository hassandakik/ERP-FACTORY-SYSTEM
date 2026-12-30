import { Button } from "@/components/ui/button";
import { Loader2, Save, RotateCcw } from "lucide-react";
import type { usePurchaseOrderEditState } from "./usePurchaseOrderEditState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { purchaseordereditCatalog } from "@/i18n/catalog/purchaseorderedit";
type Model = ReturnType<typeof usePurchaseOrderEditState>;
export function FreightCreditor({ model }: { model: Model }) {
  const { t } = useModuleTranslation(purchaseordereditCatalog);
  const linked = model.po?.linkedEdit;
  const historical = linked?.originKind === "historical-po";
  return (
    <>
      {" "}
      {historical && linked?.editable && linked.freightContext?.freightEditable && (
        <div className="space-y-2 rounded border p-3 text-sm">
          <label className="block font-medium" htmlFor="linked-freight-creditor">
            {t("purchaseorderedit.effectiveFreightCreditor")}
          </label>
          <select
            id="linked-freight-creditor"
            className="w-full rounded border bg-background p-2"
            value={model.freightCreditorSelection}
            onChange={(e) => {
              model.setFreightCreditorSelection(e.target.value);
              model.setFreightCreditorConfirmed(false);
            }}
          >
            <option value="">
              {t("purchaseorderedit.keepCurrent", {
                value: String(
                  linked.freightContext.payer === "supplier"
                    ? t("purchaseorderedit.supplier2")
                    : (linked.freightContext.accountName ?? "")
                ),
              })}
            </option>
            <option value="supplier">{t("purchaseorderedit.externalSupplier")}</option>
            {(linked.freightContext.creditorChoices ?? []).map((a) => (
              <option key={a.id} value={String(a.id)}>
                {a.code} — {a.name}
              </option>
            ))}
          </select>
          <p className="text-muted-foreground">{t("purchaseorderedit.aChangeReallocatesOnly")}</p>
          {model.freightCreditorSelection !== "" && (
            <label className="flex gap-2 items-start">
              <input
                type="checkbox"
                checked={model.freightCreditorConfirmed}
                onChange={(e) => model.setFreightCreditorConfirmed(e.target.checked)}
              />
              {t("purchaseorderedit.iConfirmTheOriginal")}
            </label>
          )}
        </div>
      )}
    </>
  );
}
function cannotSave(model: Model) {
  const linked = model.po?.linkedEdit;
  const historical = linked?.originKind === "historical-po";
  const proofRequired = historical || (linked?.additionAllowed && model.items.some((item) => item.id === undefined));
  return (
    model.updateMutation.isPending ||
    (!!linked &&
      (!linked.editable ||
        (proofRequired && model.adjustmentReason.trim().length < 8) ||
        (proofRequired && (!model.adjustmentConfirmed || model.adjustmentReference.trim().length < 5))))
  );
}
export function OrderActions({ model }: { model: Model }) {
  const { t } = useModuleTranslation(purchaseordereditCatalog);
  const linked = model.po?.linkedEdit;
  return (
    <div className="flex w-full flex-wrap items-center gap-2">
      <Button variant="outline" onClick={() => model.navigate("/daybook")} data-testid="button-cancel">
        {t("purchaseorderedit.cancel")}
      </Button>
      <Button
        variant="outline"
        onClick={model.resetOrder}
        disabled={model.updateMutation.isPending}
        data-testid="button-reset-order"
      >
        <RotateCcw className="size-4 me-2" />
        {t("purchaseorderedit.resetChanges")}
      </Button>
      <Button
        className="ms-auto min-w-36"
        onClick={model.handleSave}
        disabled={cannotSave(model)}
        data-testid="button-save"
      >
        {model.updateMutation.isPending ? (
          <Loader2 className="h-4 w-4 animate-spin me-2" />
        ) : (
          <Save className="h-4 w-4 me-2" />
        )}
        {linked && linked.originKind !== "historical-po"
          ? t("purchaseorderedit.confirmLinkedPoChanges")
          : t("purchaseorderedit.save")}
      </Button>
    </div>
  );
}

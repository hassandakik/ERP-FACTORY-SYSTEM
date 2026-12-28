import { Input } from "@/components/ui/input";
import type { usePurchaseOrderEditState } from "./usePurchaseOrderEditState";
import { PurchaseOrderEditSection } from "./PurchaseOrderEditSection";
import { PurchaseOrderEditCharges } from "./PurchaseOrderEditCharges";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { purchaseordereditCatalog } from "@/i18n/catalog/purchaseorderedit";
type Model = ReturnType<typeof usePurchaseOrderEditState>;
function canAddArticle(model: Model) {
  const linked = model.po?.linkedEdit;
  return linked?.editable && linked.additionAllowed === true;
}
function addingArticle(model: Model) {
  return canAddArticle(model) && model.items.some((item) => item.id === undefined);
}
export function OrderLinePanel({ model }: { model: Model }) {
  const linked = model.po?.linkedEdit;
  const canAdd = canAddArticle(model);
  return (
    <fieldset disabled={!!linked && !linked.editable}>
      <PurchaseOrderEditSection
        preserveLinkedIdentity={!!linked}
        allowLinkedAddition={canAdd}
        allowLinkedProductReplacement={linked?.editable === true}
        model={model}
      />
    </fieldset>
  );
}
export function OrderChargePanel({ model }: { model: Model }) {
  const linked = model.po?.linkedEdit;
  const historical = linked?.originKind === "historical-po";
  const adding = addingArticle(model);
  return (
    <fieldset disabled={!!linked && (!linked.editable || (!historical && !adding))}>
      <PurchaseOrderEditCharges
        linkedMode={!!linked}
        documentOnly={adding}
        linkedFreightContext={linked?.freightContext}
        model={model}
      />
    </fieldset>
  );
}
export function LinkedAdjustmentEvidence({ model }: { model: Model }) {
  const { t } = useModuleTranslation(purchaseordereditCatalog);
  const linked = model.po?.linkedEdit;
  if (!linked || (linked.originKind !== "historical-po" && !addingArticle(model))) return null;
  return (
    <div className="grid gap-2 rounded border p-3 text-sm sm:grid-cols-2">
      <label>
        {t("purchaseorderedit.adjustmentDocumentReference")}
        <Input
          value={model.adjustmentReference}
          onChange={(e) => model.setAdjustmentReference(e.target.value)}
          maxLength={180}
        />
      </label>
      <label className="sm:col-span-2">
        {t("purchaseorderedit.reasonReviewedDocumentEvidence")}
        <Input
          value={model.adjustmentReason}
          onChange={(e) => model.setAdjustmentReason(e.target.value)}
          maxLength={1000}
        />
      </label>
      <label className="flex items-start gap-2 sm:col-span-2">
        <input
          type="checkbox"
          checked={model.adjustmentConfirmed}
          onChange={(e) => model.setAdjustmentConfirmed(e.target.checked)}
        />
        {t("purchaseorderedit.iReviewedTheActual")}
      </label>
    </div>
  );
}

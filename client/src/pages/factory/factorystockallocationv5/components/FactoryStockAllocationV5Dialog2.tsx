import { Pencil } from "lucide-react";
import { NumericInput } from "@/components/ui/numeric-input";
import { labelled } from "../../shared/factoryA11yProps";
import type { useFactoryStockAllocationV5Model } from "../useFactoryStockAllocationV5Model";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { useLinkedDialogForm } from "@/components/form-dialog/useFormDialogForm";

type Model = ReturnType<typeof useFactoryStockAllocationV5Model>;
export function FactoryStockAllocationV5Dialog2({ model }: { model: Model }) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  const { editDraftDialog, setEditDraftDialog, editDraftQtys, setEditDraftQtys, editDraftMut, submitEditDraft } = model;
  const form = useLinkedDialogForm({ quantities: editDraftQtys });
  return (
    <FormDialog
      open={!!editDraftDialog}
      onOpenChange={(open) => {
        if (!open) setEditDraftDialog(null);
      }}
      form={form}
      title={
        <span className="flex items-center gap-2">
          <Pencil className="h-4 w-4 text-muted-foreground" />
          {t("factory-sales.editDraftQuantities")}
        </span>
      }
      onSubmit={submitEditDraft}
      submitKey="none"
      submit={{
        disabled: !editDraftDialog || editDraftDialog.articles.length === 0,
        label: t("factory-sales.save"),
        pendingLabel: t("factory-sales.saving"),
        testId: "button-v5-edit-draft-submit",
      }}
      pending={editDraftMut.isPending}
      cancel={{ label: t("factory-sales.cancel"), testId: "button-v5-edit-draft-cancel" }}
      otherErrors="caller"
      contentClassName="max-w-lg"
    >
      {editDraftDialog && (
        <div className="flex flex-col gap-4 py-1">
          <p className="text-sm text-muted-foreground">
            {tNode("factory-sales.editingExpectedQuantitiesFor", {
              proformaName: <span className="font-semibold text-foreground">{editDraftDialog.proformaName}</span>,
            })}
          </p>

          {editDraftDialog.articles.length === 0 ? (
            <p className="text-sm text-muted-foreground italic">{t("factory-sales.noEligibleDraftContainers")}</p>
          ) : (
            <div className="rounded-md border text-xs overflow-hidden">
              <div className="grid grid-cols-[1fr_60px_80px_64px] bg-muted px-3 py-2 gap-3 font-medium text-muted-foreground border-b">
                <span>{t("factory-sales.article")}</span>
                <span className="text-end">{t("factory-sales.current")}</span>
                <span className="text-end">{t("factory-sales.newQty")}</span>
                <span className="text-end">{t("factory-sales.ctrs")}</span>
              </div>
              {editDraftDialog.articles.map((a) => (
                <div
                  key={a.articleCode}
                  className="grid grid-cols-[1fr_60px_80px_64px] px-3 py-2 gap-3 items-center border-b last:border-0"
                >
                  <div>
                    <div className="font-medium truncate max-w-[180px]" title={a.productName}>
                      {a.productName}
                    </div>
                    <div className="text-[11px] text-muted-foreground font-mono">{a.articleCode}</div>
                  </div>
                  <span className="text-end font-mono tabular-nums text-muted-foreground">{a.currentExpectedQty}</span>
                  <NumericInput
                    min={0}
                    className="w-full h-7 text-xs text-end"
                    value={editDraftQtys[a.articleCode] ?? a.currentExpectedQty}
                    onChange={(e) =>
                      setEditDraftQtys((prev) => ({
                        ...prev,
                        [a.articleCode]: Math.max(0, parseInt(e.target.value) || 0),
                      }))
                    }
                    {...labelled(a.productName, `input-v5-edit-draft-qty-${a.articleCode}`)}
                  />
                  <span className="text-end text-muted-foreground tabular-nums font-mono">{a.eligibleCount}×</span>
                </div>
              ))}
            </div>
          )}

          <p className="text-xs text-muted-foreground bg-warning-soft border border-warning-soft-border rounded-md px-3 py-2">
            {t("factory-sales.onlyDraftContainersThat")}
          </p>
        </div>
      )}
    </FormDialog>
  );
}

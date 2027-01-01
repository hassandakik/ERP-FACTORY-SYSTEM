import { RefreshCw } from "lucide-react";
import type { useFactoryPendingInvoiceVerifyModel } from "../useFactoryPendingInvoiceVerifyModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextareaField } from "@/components/form-dialog/FormDialogFields";
import { useLinkedDialogForm } from "@/components/form-dialog/useFormDialogForm";

type Model = ReturnType<typeof useFactoryPendingInvoiceVerifyModel>;

/** Shows that references go one per line. */
const SAMPLE_REFERENCES = "BAL-001\nBAL-002\nBAL-003";

export function FactoryPendingInvoiceVerifyDialog7({ model }: { model: Model }) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  const {
    showRecoverDialog,
    setShowRecoverDialog,
    recoverInput,
    setRecoverInput,
    recoverTab,
    setRecoverTab,
    recoverBalesMutation,
    autoRecoverMutation,
  } = model;
  const form = useLinkedDialogForm({ references: recoverInput });
  const manual = recoverTab === "manual";
  const references = enteredReferences(recoverInput);
  return (
    <FormDialog
      open={showRecoverDialog}
      onOpenChange={(open) => {
        setShowRecoverDialog(open);
        if (!open) setRecoverTab("auto");
      }}
      form={form}
      title={t("factory-sales.recoverBalesAdmin")}
      onSubmit={() => (manual ? recoverBalesMutation.mutate(references) : autoRecoverMutation.mutate())}
      submit={{
        disabled: manual && references.length === 0,
        label: (
          <>
            <RefreshCw className="me-2 h-4 w-4" />
            {manual
              ? t("factory-sales.recoverBales", { count: references.length })
              : t("factory-sales.autoRecoverFromStock")}
          </>
        ),
        pendingLabel: t("factory-sales.recovering"),
        testId: manual ? "button-confirm-recover" : "button-confirm-auto-recover",
      }}
      pending={manual ? recoverBalesMutation.isPending : autoRecoverMutation.isPending}
      cancel={{ label: t("factory-sales.cancel"), testId: "button-cancel-recover" }}
      otherErrors="caller"
      contentClassName="max-w-lg"
    >
      {/* Tab switcher */}
      <div className="flex rounded-md border overflow-hidden text-sm">
        <button
          type="button"
          className={`flex-1 px-3 py-2 font-medium transition-colors ${recoverTab === "auto" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover-elevate"}`}
          onClick={() => setRecoverTab("auto")}
          data-testid="tab-auto-recover"
        >
          {t("factory-sales.autoRecoverFromStock")}
        </button>
        <button
          type="button"
          className={`flex-1 px-3 py-2 font-medium transition-colors border-s ${recoverTab === "manual" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover-elevate"}`}
          onClick={() => setRecoverTab("manual")}
          data-testid="tab-manual-recover"
        >
          {t("factory-sales.manualByReference")}
        </button>
      </div>

      {recoverTab === "auto" && (
        <>
          <p className="text-sm text-muted-foreground">{t("factory-sales.automaticallyFindsBalesFrom")}</p>
          <div className="rounded-md border border-warning-soft-border bg-warning-soft px-3 py-2 text-xs text-warning-soft-foreground">
            <strong>{t("factory-sales.important")}</strong> {t("factory-sales.thisPicksBalesBy")}
          </div>
        </>
      )}

      {recoverTab === "manual" && (
        <>
          <p className="text-sm text-muted-foreground">{t("factory-sales.pasteTheBaleReference")}</p>
          <FormTextareaField
            control={form.control}
            name="references"
            label={<span className="sr-only">{t("factory-sales.manualByReference")}</span>}
            onValueChange={setRecoverInput}
            textareaProps={{
              placeholder: SAMPLE_REFERENCES,
              rows: 8,
              className: "font-mono text-sm",
            }}
            testId="input-recover-bales"
          />
          <p className="text-xs text-muted-foreground">
            {tNode("factory-sales.sqlToFindAvailable", {
              value: (
                <code className="block mt-1 p-2 bg-muted rounded-sm text-xs whitespace-pre-wrap">
                  {`SELECT reference_number, article_code, status\nFROM factory_bales\nWHERE status IN ('SOLD','RESERVED_FOR_ORDER','IN_STOCK')\nAND NOT EXISTS (\n  SELECT 1 FROM customer_order_bales cob\n  WHERE cob.bale_id = factory_bales.id\n)\nORDER BY updated_at DESC;`}
                </code>
              ),
            })}
          </p>
        </>
      )}
    </FormDialog>
  );
}

/** One bale reference per line. */
function enteredReferences(text: string) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

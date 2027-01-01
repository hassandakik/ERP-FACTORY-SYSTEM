import { formatUsd } from "@/lib/moneyDisplay";
import { z } from "zod";

import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormSelectField } from "@/components/form-dialog/FormDialogFields";
import { requiredChoice } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import type { useFactoryInvoiceDetailModel } from "../useFactoryInvoiceDetailModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

const proformaSchema = z.object({ proformaId: requiredChoice() });

type Model = ReturnType<typeof useFactoryInvoiceDetailModel>;

export function FactoryInvoiceDetailDialog3({ model }: { model: Model }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const {
    showProformaDialog,
    setShowProformaDialog,
    selectedProformaId,
    setSelectedProformaId,
    proformas,
    selectedProforma,
    applyProformaMutation,
  } = model;
  const form = useFormDialogForm(proformaSchema, { proformaId: "" });
  return (
    <FormDialog
      open={showProformaDialog}
      onOpenChange={setShowProformaDialog}
      form={form}
      title={t("factory-sales.applyProformaPrices")}
      resetValues={() => ({ proformaId: selectedProformaId })}
      onSubmit={(values) => applyProformaMutation.mutateAsync(parseInt(values.proformaId))}
      pending={applyProformaMutation.isPending}
      submit={{
        label: t("factory-sales.applyPrices"),
        pendingLabel: t("factory-sales.applying"),
        hidden: proformas.length === 0,
        testId: "button-confirm-proforma",
      }}
      contentClassName="max-w-md"
      otherErrors="caller"
      cancel={{ testId: "button-cancel-proforma" }}
    >
      <p className="text-sm text-muted-foreground">{t("factory-sales.selectAProformaTo")}</p>
      {proformas.length === 0 ? (
        <p className="text-sm text-muted-foreground italic">{t("factory-sales.noProformasFoundFor")}</p>
      ) : (
        <FormSelectField
          control={form.control}
          name="proformaId"
          label={t("factory-sales.proforma")}
          testId="select-proforma"
          placeholder={t("factory-sales.selectAProforma")}
          onValueChange={setSelectedProformaId}
          options={proformas.map((p) => ({
            value: String(p.id),
            label: t("factory-sales.lines3", {
              count: Number(p.lineCount),
              name: String(p.name),
              lineCount: String(p.lineCount),
            }),
            testId: `option-proforma-${p.id}`,
          }))}
        />
      )}
      {selectedProformaId && selectedProforma?.lines?.length ? (
        <div className="rounded-md border p-3 space-y-1 max-h-48 overflow-y-auto">
          <p className="text-xs font-medium text-muted-foreground mb-2">{t("factory-sales.priceLinesInThis")}</p>
          {selectedProforma.lines.map((l, i) => (
            <div key={i} className="flex justify-between text-sm">
              <span className="text-muted-foreground">{l.articleCode}</span>
              <span className="font-medium">{formatUsd(parseFloat(l.pricePerBale))}</span>
            </div>
          ))}
        </div>
      ) : null}
    </FormDialog>
  );
}

import { ArrowLeftRight } from "lucide-react";
import { z } from "zod";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { requiredText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import type { useFactoryInvoiceDetailModel } from "../useFactoryInvoiceDetailModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

type Model = ReturnType<typeof useFactoryInvoiceDetailModel>;

const exchangeSchema = z.object({ newBaleReference: requiredText() });

export function FactoryInvoiceDetailDialog5({ model }: { model: Model }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const { exchangeBale, setExchangeBale, exchangeMutation } = model;
  const form = useFormDialogForm(exchangeSchema, { newBaleReference: "" });
  return (
    <FormDialog
      open={exchangeBale !== null}
      onOpenChange={(open) => {
        if (!open) setExchangeBale(null);
      }}
      form={form}
      title={
        <span className="text-base flex items-center gap-2">
          <ArrowLeftRight className="h-4 w-4" />
          {t("factory-sales.exchangeBale")}
        </span>
      }
      resetValues={{ newBaleReference: "" }}
      onSubmit={async (values) => {
        if (!exchangeBale) return;
        await exchangeMutation.mutateAsync({
          orderBaleId: exchangeBale.orderBaleId,
          newBaleReference: values.newBaleReference,
        });
      }}
      pending={exchangeMutation.isPending}
      submit={{
        label: (
          <>
            <ArrowLeftRight className="me-2 h-4 w-4" />
            {t("factory-sales.exchange")}
          </>
        ),
        pendingLabel: t("factory-sales.exchanging"),
        testId: "button-confirm-exchange",
      }}
      otherErrors="caller"
      confirmDiscard={false}
      contentClassName="max-w-sm"
      cancel={{ testId: "button-cancel-exchange" }}
    >
      <div className="rounded-md border bg-muted/30 px-3 py-2 text-sm">
        <span className="text-muted-foreground">{t("factory-sales.removing2")} </span>
        <span className="font-mono font-medium">{exchangeBale?.reference}</span>
      </div>
      <FormTextField
        control={form.control}
        name="newBaleReference"
        label={t("factory-sales.replacementBaleReference")}
        required
        description={t("factory-sales.theReplacementBaleMust")}
        testId="input-exchange-bale-ref"
        inputProps={{ placeholder: t("factory-sales.eGRef12345"), autoFocus: true }}
      />
    </FormDialog>
  );
}

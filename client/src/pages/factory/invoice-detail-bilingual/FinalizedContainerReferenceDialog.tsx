import type { Dispatch, SetStateAction } from "react";
import { useRecordChangeMutation } from "@/hooks/useRecordChangeMutation";
import { useState } from "react";
import { Plus, Minus, ScanLine } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { requiredText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import type { OrderDetail } from "../factoryinvoicedetail/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, factorySalesText } from "@/i18n/catalog/factory-sales";
import { saveErrorToast } from "@/lib/saveErrorToast";

const PRICE = /^\d{1,12}(?:\.\d{1,6})?$/;
const referenceSchema = z.object({
  reference: requiredText(),
  unitPrice: z
    .string()
    .trim()
    .refine((value) => !value || PRICE.test(value), {
      error: () => factorySalesText("factory-sales.enterAPriceWithAt"),
    }),
  reason: z
    .string()
    .trim()
    .min(5, { error: () => factorySalesText("factory-sales.giveAReasonOfAt") }),
});
type ReferenceValues = z.infer<typeof referenceSchema>;
const EMPTY: ReferenceValues = { reference: "", unitPrice: "", reason: "" };

type ReferenceAction = "add" | "remove";

function useReferenceCorrectionMutation(order: OrderDetail, action: ReferenceAction, onSaved: () => void) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const { toast } = useToast();
  return useRecordChangeMutation({
    mutationFn: async (values: ReferenceValues) => {
      const response = await fetch("/api/factory/finalized-sale-returns/apply", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: order.id,
          expectedTotal: String(order.grandTotal),
          reason: values.reason,
          confirmReturn: true,
          referenceCorrection: {
            action,
            reference: values.reference,
            expectedQty: Number(order.totalQtyBales),
            ...(action === "add" && values.unitPrice ? { unitPrice: values.unitPrice } : {}),
          },
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || t("factory-sales.unableToCorrectThis"));
      return data as { reference: string; originalTotal: string; revisedTotal: string };
    },
    onSuccess: async (result) => {
      await queryClient.invalidateQueries();
      toast({
        title: action === "add" ? t("factory-sales.refAddedToFinalized") : t("factory-sales.refReturnedToStock"),
        description: t("factory-sales.invoiceTotal", {
          reference: String(result.reference),
          originalTotal: String(result.originalTotal),
          revisedTotal: String(result.revisedTotal),
        }),
      });
      onSaved();
    },
    onError: saveErrorToast(toast, { title: t("factory-sales.correctionNotSaved") }),
  });
}

function ReferenceActionToggle({
  action,
  disabled,
  onSwitch,
}: {
  action: ReferenceAction;
  disabled: boolean;
  onSwitch: (next: ReferenceAction) => void;
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="grid grid-cols-2 gap-2">
      <Button
        type="button"
        variant={action === "add" ? "default" : "outline"}
        disabled={disabled}
        onClick={() => onSwitch("add")}
      >
        <Plus className="me-2 h-4 w-4" /> {t("factory-sales.addRef")}
      </Button>
      <Button
        type="button"
        variant={action === "remove" ? "default" : "outline"}
        disabled={disabled}
        onClick={() => onSwitch("remove")}
      >
        <Minus className="me-2 h-4 w-4" /> {t("factory-sales.removeRef")}
      </Button>
    </div>
  );
}

export function FinalizedContainerReferenceDialog({ order }: { order: OrderDetail }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const [open, setOpen] = useState(false);
  const [action, setAction] = useState<ReferenceAction>("add");
  const form = useFormDialogForm(referenceSchema, EMPTY);
  const reference = form.watch("reference");
  const switchAction = (next: ReferenceAction) => {
    setAction(next);
    form.reset(EMPTY);
  };

  const matched = (order.bales ?? []).find((b) => b.baleReference.toLowerCase() === reference.trim().toLowerCase());
  const mutation = useReferenceCorrectionMutation(order, action, () => setOpen(false));

  return (
    <>
      <AddRemoveRefButton setAction={setAction} setOpen={setOpen} />
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        form={form}
        title={t("factory-sales.correctFinalizedContainer")}
        description={t("factory-sales.refsTotal", {
          containerNumber: String(order.containerNumber || order.invoiceNumber),
          totalQtyBales: String(order.totalQtyBales),
          grandTotal: String(order.grandTotal),
        })}
        resetValues={EMPTY}
        onSubmit={(values) => mutation.mutateAsync(values)}
        pending={mutation.isPending}
        submitVariant={action === "remove" ? "destructive" : "default"}
        submitLabel={action === "add" ? t("factory-sales.confirmAddRef") : t("factory-sales.confirmRemoveRef")}
        otherErrors="caller"
        contentClassName="max-w-md"
        submitTestId="button-save-finalized-ref"
      >
        <ReferenceActionToggle action={action} disabled={mutation.isPending} onSwitch={switchAction} />
        <FormTextField
          control={form.control}
          name="reference"
          label={t("factory-sales.baleReferenceBarcode")}
          description={
            matched
              ? t("factory-sales.kg8", {
                  baleName: String(matched.baleName),
                  weight: String(matched.weight),
                  priceUsed: String(matched.priceUsed),
                })
              : undefined
          }
          inputProps={{
            autoFocus: true,
            keepAutoFocusOnPhone: true,
            maxLength: 100,
            placeholder: t("factory-sales.scanOrEnterExact"),
          }}
        />
        {action === "add" && (
          <FormTextField
            control={form.control}
            name="unitPrice"
            label={t("factory-sales.unitSellingPriceOptional")}
            description={t("factory-sales.leaveBlankToUse")}
            inputProps={{ inputMode: "decimal", placeholder: t("factory-sales.useInvoiceProformaPrice") }}
          />
        )}
        <FormTextField
          control={form.control}
          name="reason"
          label={t("factory-sales.reason")}
          inputProps={{ maxLength: 500, placeholder: t("factory-sales.reasonForCorrectingThe") }}
        />
        <p className="text-sm font-medium">
          {action === "add" ? t("factory-sales.byConfirmingYouAttest") : t("factory-sales.byConfirmingYouAttest2")}
        </p>
        <p className="text-xs text-muted-foreground">{t("factory-sales.theInvoiceStaysFinalized")}</p>
      </FormDialog>
    </>
  );
}

function AddRemoveRefButton({
  setAction,
  setOpen,
}: {
  setAction: Dispatch<SetStateAction<ReferenceAction>>;
  setOpen: Dispatch<SetStateAction<boolean>>;
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <Button
      variant="outline"
      onClick={() => {
        setAction("add");
        setOpen(true);
      }}
      data-testid="button-edit-finalized-refs"
    >
      <ScanLine className="me-2 h-4 w-4" /> {t("factory-sales.addRemoveRef")}
    </Button>
  );
}

import { useRecordChangeMutation } from "@/hooks/useRecordChangeMutation";
import { useState } from "react";
import { Plus, Minus, ScanLine } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormCheckboxField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { requiredText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import type { OrderDetail } from "../factoryinvoicedetail/types";

const PRICE = /^\d{1,12}(?:\.\d{1,6})?$/;
const referenceSchema = z.object({
  reference: requiredText(),
  unitPrice: z
    .string()
    .trim()
    .refine((value) => !value || PRICE.test(value), "Enter a price with at most 6 decimals."),
  reason: z.string().trim().min(5, "Give a reason of at least 5 characters."),
  confirmed: z.boolean().refine(Boolean, "Confirm the physical REF first."),
});
type ReferenceValues = z.infer<typeof referenceSchema>;
const EMPTY: ReferenceValues = { reference: "", unitPrice: "", reason: "", confirmed: false };

type ReferenceAction = "add" | "remove";

function useReferenceCorrectionMutation(order: OrderDetail, action: ReferenceAction, onSaved: () => void) {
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
          confirmReturn: values.confirmed,
          referenceCorrection: {
            action,
            reference: values.reference,
            expectedQty: Number(order.totalQtyBales),
            ...(action === "add" && values.unitPrice ? { unitPrice: values.unitPrice } : {}),
          },
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to correct this invoice.");
      return data as { reference: string; originalTotal: string; revisedTotal: string };
    },
    onSuccess: async (result) => {
      await queryClient.invalidateQueries();
      toast({
        title: action === "add" ? "REF added to finalized invoice" : "REF returned to stock",
        description: result.reference + " · Invoice total: " + result.originalTotal + " → " + result.revisedTotal,
      });
      onSaved();
    },
    onError: (error: Error) =>
      toast({ title: "Correction not saved", description: error.message, variant: "destructive" }),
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
  return (
    <div className="grid grid-cols-2 gap-2">
      <Button
        type="button"
        variant={action === "add" ? "default" : "outline"}
        disabled={disabled}
        onClick={() => onSwitch("add")}
      >
        <Plus className="me-2 h-4 w-4" /> Add REF
      </Button>
      <Button
        type="button"
        variant={action === "remove" ? "default" : "outline"}
        disabled={disabled}
        onClick={() => onSwitch("remove")}
      >
        <Minus className="me-2 h-4 w-4" /> Remove REF
      </Button>
    </div>
  );
}

export function FinalizedContainerReferenceDialog({ order }: { order: OrderDetail }) {
  const [open, setOpen] = useState(false);
  const [action, setAction] = useState<ReferenceAction>("add");
  const form = useFormDialogForm(referenceSchema, EMPTY);
  const reference = form.watch("reference");
  // Any change to what is being corrected needs a fresh confirmation.
  const unconfirm = () => {
    if (form.getValues("confirmed")) form.setValue("confirmed", false, { shouldValidate: true });
  };
  const switchAction = (next: ReferenceAction) => {
    setAction(next);
    form.reset(EMPTY);
  };

  const matched = (order.bales ?? []).find((b) => b.baleReference.toLowerCase() === reference.trim().toLowerCase());
  const mutation = useReferenceCorrectionMutation(order, action, () => setOpen(false));

  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setAction("add");
          setOpen(true);
        }}
        data-testid="button-edit-finalized-refs"
      >
        <ScanLine className="me-2 h-4 w-4" /> Add / Remove REF
      </Button>
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        form={form}
        title="Correct finalized container"
        description={`${order.containerNumber || order.invoiceNumber} · ${order.totalQtyBales} REFs · Total ${order.grandTotal}`}
        resetValues={EMPTY}
        onSubmit={(values) => mutation.mutateAsync(values)}
        pending={mutation.isPending}
        submitVariant={action === "remove" ? "destructive" : "default"}
        submitLabel={action === "add" ? "Add REF & update invoice" : "Remove REF & update invoice"}
        otherErrors="caller"
        contentClassName="max-w-md"
        submitTestId="button-save-finalized-ref"
      >
        <ReferenceActionToggle action={action} disabled={mutation.isPending} onSwitch={switchAction} />
        <FormTextField
          control={form.control}
          name="reference"
          label="Bale reference / barcode"
          onValueChange={unconfirm}
          description={matched ? `${matched.baleName} · ${matched.weight} kg · ${matched.priceUsed}` : undefined}
          inputProps={{
            autoFocus: true,
            keepAutoFocusOnPhone: true,
            maxLength: 100,
            placeholder: "Scan or enter exact REF",
          }}
        />
        {action === "add" && (
          <FormTextField
            control={form.control}
            name="unitPrice"
            label="Unit selling price (optional)"
            onValueChange={unconfirm}
            description="Leave blank to use the existing invoice or linked proforma rate. For a new article without a rate, enter the agreed price per bale."
            inputProps={{ inputMode: "decimal", placeholder: "Use invoice / proforma price" }}
          />
        )}
        <FormTextField
          control={form.control}
          name="reason"
          label="Reason"
          onValueChange={unconfirm}
          inputProps={{ maxLength: 500, placeholder: "Reason for correcting the loading" }}
        />
        <FormCheckboxField
          control={form.control}
          name="confirmed"
          label={
            action === "add"
              ? "I confirm this physical REF belongs in the container."
              : "I confirm this physical REF is no longer in the container and is returned to stock."
          }
        />
        <p className="text-xs text-muted-foreground">
          The invoice stays finalized. Stock, accounting, totals and exports will be updated together.
        </p>
      </FormDialog>
    </>
  );
}

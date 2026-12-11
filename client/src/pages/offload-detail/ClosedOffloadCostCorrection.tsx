import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import {
  FormCheckboxField,
  FormSelectField,
  FormTextField,
  FormTextareaField,
} from "@/components/form-dialog/FormDialogFields";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { confirmAction } from "@/components/ConfirmHost";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { OffloadDetailData } from "./OffloadDetailChargeRow";

const schema = z.object({
  voucher: z.string().min(1, "Select the original charge voucher."),
  amount: z.string().regex(/^\d+(\.\d{1,2})?$/, "Enter the exact corrected amount."),
  reason: z.string().trim().min(3, "Enter at least 3 characters."),
  quantities: z.record(z.string(), z.string()),
  reviewed: z.boolean().refine((v) => v, "Confirm the verified quantities."),
});
type Values = z.infer<typeof schema>;
const empty: Values = { voucher: "", amount: "", reason: "", quantities: {}, reviewed: false };

export function ClosedOffloadCostCorrection({ offload }: { offload: OffloadDetailData }) {
  const [snapshot, setSnapshot] = useState<OffloadDetailData["managementCostCorrection"]>();
  const data = snapshot ?? offload.managementCostCorrection;
  const [open, setOpen] = useState(false);
  const form = useFormDialogForm(schema, empty);
  const { toast } = useToast();
  const stock = data?.stock.filter((r) => r.locationId != null) ?? [];
  const m = useMutation({
    mutationFn: async (values: Values) => {
      const selected = data?.charges.find((c) => String(c.id) === values.voucher);
      if (!selected) throw Error("Select the original charge voucher.");
      const r = await apiRequest("POST", "/api/offloads/" + offload.id + "/toggle-optional", {
        managementCostCorrection: {
          voucherId: selected.id,
          newAmount: values.amount,
          expectedRevision: selected.revision,
          reason: values.reason,
          allocations: stock.map((r) => ({
            stockItemId: r.stockItemId,
            locationId: r.locationId!,
            quantity: values.quantities[r.stockItemId + "_" + r.locationId] || "0",
          })),
        },
      });
      return r.json();
    },
    onSuccess: (r) => {
      setOpen(false);
      void queryClient.invalidateQueries();
      toast({
        title: r.changed ? "Landed cost correction posted" : "No cost change",
        description: r.changed ? `Stock: USD ${r.stockDelta}; sold cost: USD ${r.soldDelta}` : "No voucher created.",
      });
    },
    onError: (e: Error) => toast({ title: "Cost correction failed", description: e.message, variant: "destructive" }),
  });
  if (!offload.managementCostCorrection?.charges.length && !open) return null;
  if (!data) return null;
  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setSnapshot(offload.managementCostCorrection);
          form.reset(empty);
          setOpen(true);
        }}
      >
        Correct locked landed cost
      </Button>
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        form={form}
        title={`Correct landed cost — ${offload.containerNumber}`}
        description="Original offload and accounting entries remain unchanged. Enter the corrected charge and verify the units from this container that remain in each location. The balance is treated as sold cost; never enter an estimated allocation."
        submitLabel="Post correction"
        pending={m.isPending}
        onSubmit={async (values) => {
          if (
            await confirmAction({
              title: "Post correction",
              description: "Post this landed cost correction in the current period?",
            })
          )
            m.mutate(values);
        }}
      >
        <FormSelectField
          control={form.control}
          name="voucher"
          label="Original charge voucher"
          required
          options={data.charges.map((c) => ({ value: String(c.id), label: `${c.number} — USD ${c.amount}` }))}
          onValueChange={(value) => {
            form.setValue("amount", data.charges.find((c) => String(c.id) === value)?.amount ?? "");
            form.setValue("reviewed", false);
          }}
        />
        <FormTextField
          control={form.control}
          name="amount"
          label="Correct charge (USD)"
          required
          inputProps={{ inputMode: "decimal" }}
          onValueChange={() => form.setValue("reviewed", false)}
        />
        <div className="max-h-[35vh] overflow-y-auto space-y-2">
          {stock.map((r) => {
            const key = r.stockItemId + "_" + r.locationId;
            return (
              <div key={key} className="grid grid-cols-2 gap-2 items-center text-sm">
                <div>
                  {r.code} {r.name}
                  <p className="text-muted-foreground">
                    {r.locationName} · Received {r.received} · Stock {r.available}
                  </p>
                </div>
                <FormTextField
                  control={form.control}
                  name={`quantities.${key}`}
                  label="Verified remaining units"
                  inputProps={{ inputMode: "decimal", placeholder: "0" }}
                  onValueChange={() => form.setValue("reviewed", false)}
                />
              </div>
            );
          })}
        </div>
        <FormTextareaField control={form.control} name="reason" label="Reason and allocation evidence" required />
        <FormCheckboxField
          control={form.control}
          name="reviewed"
          label="I have verified the remaining quantities across all locations and the actual charge difference. Unallocated units have been sold or consumed."
        />
      </FormDialog>
    </>
  );
}

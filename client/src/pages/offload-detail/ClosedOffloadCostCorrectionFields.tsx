import { FormSelectField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import type { OffloadDetailData } from "./OffloadDetailChargeRow";
import type { ClosedOffloadCostCorrectionState } from "./useClosedOffloadCostCorrection";

type FieldsProps = {
  form: ClosedOffloadCostCorrectionState["form"];
  data: NonNullable<OffloadDetailData["managementCostCorrection"]>;
  stock: ClosedOffloadCostCorrectionState["stock"];
};

/** Original voucher, corrected amount and per-location verified quantities for a landed cost correction. */
export function ClosedOffloadCostCorrectionFields({ form, data, stock }: FieldsProps) {
  return (
    <>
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
    </>
  );
}

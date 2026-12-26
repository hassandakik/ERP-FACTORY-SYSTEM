import { FormSelectField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import type { OffloadDetailData } from "./OffloadDetailChargeRow";
import type { ClosedOffloadCostCorrectionState } from "./useClosedOffloadCostCorrection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offloadDetailCatalog } from "@/i18n/catalog/offload-detail";

type FieldsProps = {
  form: ClosedOffloadCostCorrectionState["form"];
  data: NonNullable<OffloadDetailData["managementCostCorrection"]>;
  stock: ClosedOffloadCostCorrectionState["stock"];
};

/** Original voucher, corrected amount and per-location verified quantities for a landed cost correction. */
export function ClosedOffloadCostCorrectionFields({ form, data, stock }: FieldsProps) {
  const { t, tNode } = useModuleTranslation(offloadDetailCatalog);
  return (
    <>
      <FormSelectField
        control={form.control}
        name="voucher"
        label={t("offload-detail.originalCharge")}
        required
        options={data.charges.map((c) => ({
          value: String(c.id),
          label: t("offload-detail.usd", { number: c.number, amount: c.amount }),
        }))}
        onValueChange={(value) => {
          form.setValue("amount", data.charges.find((c) => String(c.id) === value)?.amount ?? "");
          form.setValue("reviewed", false);
        }}
      />
      <FormTextField
        control={form.control}
        name="amount"
        label={t("offload-detail.correctChargeUsd")}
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
                  {tNode("offload-detail.receivedStock", {
                    locationName: r.locationName,
                    received: r.received,
                    available: r.available,
                  })}
                </p>
              </div>
              <FormTextField
                control={form.control}
                name={`quantities.${key}`}
                label={t("offload-detail.verifiedRemaining")}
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

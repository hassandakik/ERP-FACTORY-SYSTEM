import { useState, useRef } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField, FormCheckboxField } from "@/components/form-dialog/FormDialogFields";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { useSaveAction } from "@/hooks/use-save-action";
import { API } from "@/lib/api/endpoints";
import { apiRequest } from "@/lib/queryClient";
import { getAppDate } from "@/lib/queryClientGetAppDate";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { intercompanyCatalog } from "@/i18n/catalog/intercompany";
import { formatQuantity } from "@/lib/format";
import { formatUsd } from "@/lib/moneyDisplay";
import type { OffloadDetailData } from "./OffloadDetailChargeRow";

const returnSchema = z.object({
  rows: z.array(z.object({ receiptItemId: z.number(), quantity: z.string(), reference: z.string() })),
  charges: z.string().min(1),
  reference: z.string().trim().min(5),
  reason: z.string().trim().min(8),
  confirmed: z.boolean().refine((value) => value),
});
type ReturnValues = z.infer<typeof returnSchema>;
function defaultValues(offload: OffloadDetailData): ReturnValues {
  return {
    rows: offload.items.map((item) => ({ receiptItemId: item.id, quantity: "", reference: "" })),
    charges: String(offload.poCharges.documentCharges),
    reference: "",
    reason: "",
    confirmed: false,
  };
}

function selectedRows(values: ReturnValues) {
  return values.rows.filter((row) => Number(row.quantity) > 0);
}

function usePartialReturn(offload: OffloadDetailData) {
  const { t } = useModuleTranslation(intercompanyCatalog);
  const [open, setOpen] = useState(false);
  const key = useRef("");
  const defaults = defaultValues(offload);
  const form = useFormDialogForm(returnSchema, defaults);
  const values = form.watch();
  const selected = selectedRows(values);
  const quantity = selected.reduce((sum, row) => sum + Number(row.quantity), 0);
  const valid = isValidReturn({ offload, selected, quantity, ...values });
  const mutation = useSaveAction({
    mutationFn: async (submitted: ReturnValues) => {
      const response = await apiRequest(
        "PATCH",
        `${API.intercompanyContainerTrading.linkedTrades.path}/${offload.linkedTradeId}`,
        {
          expectedVersion: offload.linkedTradeVersion,
          requestKey: key.current,
          postingDate: getAppDate(),
          reason: submitted.reason,
          partialReturn: {
            receiptId: -offload.id,
            documentCharges: submitted.charges,
            documentReference: submitted.reference,
            confirmed: true,
            rows: selectedRows(submitted),
          },
        }
      );
      return response.json();
    },
    invalidate: [
      {
        predicate: ({ queryKey }) =>
          /^\/api\/(offloads|containers|daybook|tracking|inventory|stock|stats|vouchers|ledger-accounts|accounts|account-statement|intercompany-container-trading)(\/|$)/.test(
            String(queryKey[0])
          ),
      },
    ],
    waitForRefresh: true,
    success: t("intercompany.partialReturnSaved"),
    errorTitle: t("intercompany.linkedOffloadNotChanged"),
    onSaved: () => setOpen(false),
  });
  const openDialog = () => {
    key.current = "linked-return-" + crypto.randomUUID();
    setOpen(true);
  };
  const requireReconfirm = () => form.setValue("confirmed", false, { shouldValidate: true });
  return { open, setOpen, openDialog, defaults, form, quantity, valid, mutation, requireReconfirm };
}

export function LinkedReceiptPartialReturn({ offload }: { offload: OffloadDetailData }) {
  const { t } = useModuleTranslation(intercompanyCatalog);
  const model = usePartialReturn(offload);
  return (
    <>
      <Button variant="outline" onClick={model.openDialog}>
        {t("intercompany.partialReturn")}
      </Button>
      <FormDialog
        open={model.open}
        onOpenChange={model.setOpen}
        form={model.form}
        resetValues={model.defaults}
        title={t("intercompany.partialReturn")}
        description={t("intercompany.partialReturnDescription")}
        submitLabel={t("intercompany.partialReturnPost")}
        submitDisabled={!model.valid}
        pending={model.mutation.isPending}
        contentClassName="max-w-2xl"
        onSubmit={(values) => model.mutation.mutateAsync(values)}
        otherErrors="caller"
      >
        <PartialReturnFields offload={offload} model={model} />
      </FormDialog>
    </>
  );
}

function PartialReturnFields({
  offload,
  model,
}: {
  offload: OffloadDetailData;
  model: ReturnType<typeof usePartialReturn>;
}) {
  const { t } = useModuleTranslation(intercompanyCatalog);
  const { control } = model.form;
  const shared = { control, onValueChange: model.requireReconfirm };
  return (
    <>
      <PartialReturnRows offload={offload} model={model} />
      <FormTextField
        {...shared}
        name="charges"
        label={t("intercompany.partialReturnDocumentCharges")}
        description={formatUsd(offload.poCharges.documentCharges)}
        inputProps={{ type: "number", min: "0", step: "0.01" }}
        testId="return-doc-charges"
      />
      <FormTextField
        {...shared}
        name="reference"
        label={t("intercompany.partialReturnDocument")}
        testId="return-reference"
      />
      <FormTextField {...shared} name="reason" label={t("intercompany.partialReturnReason")} testId="return-reason" />
      <p>
        {t("intercompany.partialReturnQuantity")}: {formatQuantity(model.quantity)}
      </p>
      <FormCheckboxField
        control={control}
        name="confirmed"
        label={t("intercompany.partialReturnConfirm")}
        testId="return-confirm"
      />
    </>
  );
}

function PartialReturnRows({
  offload,
  model,
}: {
  offload: OffloadDetailData;
  model: ReturnType<typeof usePartialReturn>;
}) {
  const { t } = useModuleTranslation(intercompanyCatalog);
  const shared = { control: model.form.control, onValueChange: model.requireReconfirm };
  return (
    <div className="space-y-3">
      {offload.items.map((item, index) => (
        <div key={item.id} className="grid gap-2 sm:grid-cols-[1fr_6rem_1fr] items-center">
          <p>
            {item.stockItemName} ({formatQuantity(Number(item.quantity))})
          </p>
          <FormTextField
            {...shared}
            name={`rows.${index}.quantity`}
            label={t("intercompany.partialReturnQuantity")}
            inputProps={{ type: "number", min: "0", max: item.quantity, step: "1" }}
            testId={`return-qty-${item.id}`}
          />
          <FormTextField
            {...shared}
            name={`rows.${index}.reference`}
            label={t("intercompany.partialReturnReferences")}
            testId={`return-refs-${item.id}`}
          />
        </div>
      ))}
    </div>
  );
}

export function PartialReturnSummary({ offload }: { offload: OffloadDetailData }) {
  const { t } = useModuleTranslation(intercompanyCatalog);
  const partial = offload.linkedPartialReturn;
  if (!partial) return null;
  return (
    <section className="rounded-md border p-4 space-y-2">
      <h2 className="font-semibold">{t("intercompany.partialReturnSaved")}</h2>
      <p>
        {t("intercompany.partialReturnDocument")}: {partial.documentReference}
      </p>
      <p>
        {t("intercompany.partialReturnCredit")}: {formatUsd(Number(partial.totalCredit))}
      </p>
      <p>
        {t("intercompany.partialReturnDocumentCharges")}: {formatUsd(Number(partial.documentCharges))}
      </p>
      <p>
        {t("intercompany.partialReturnNetTotal")}: {formatUsd(Number(partial.netLandedCost))}
      </p>
      <ul className="space-y-1">
        {partial.rows.map((row) => (
          <li className="break-words" key={row.receiptItemId}>
            {offload.items.find((item) => item.id === row.receiptItemId)?.stockItemName}:{" "}
            {formatQuantity(Number(row.quantity))} ({row.reference})
          </li>
        ))}
      </ul>
    </section>
  );
}

function isValidReturn({
  offload,
  selected,
  quantity,
  charges,
  reference,
  reason,
  confirmed,
}: {
  offload: OffloadDetailData;
  selected: ReturnValues["rows"];
  quantity: number;
  charges: string;
  reference: string;
  reason: string;
  confirmed: boolean;
}) {
  return (
    selected.length > 0 &&
    quantity < Number(offload.totalBales) &&
    selected.every(
      (r) =>
        Number.isInteger(Number(r.quantity)) &&
        Number(r.quantity) <= Number(offload.items.find((item) => item.id === r.receiptItemId)?.quantity) &&
        r.reference.trim().length >= 4
    ) &&
    charges.trim() !== "" &&
    Number(charges) >= 0 &&
    Number(charges) <= offload.poCharges.documentCharges &&
    reference.trim().length >= 5 &&
    reason.trim().length >= 8 &&
    confirmed
  );
}

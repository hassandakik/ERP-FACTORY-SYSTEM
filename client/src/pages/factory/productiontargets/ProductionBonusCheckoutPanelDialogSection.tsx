// Extracted from ./ProductionBonusCheckoutPanel.tsx to keep that module under the source-size cap.
import { isDate, usd } from "./ProductionBonusCheckoutPanelSummarizeByWorker";
import { useProductionBonusCheckoutPanelState } from "./useProductionBonusCheckoutPanelState";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { FormAccountField } from "@/components/form-dialog/FormAccountField";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { requiredChoice } from "@/components/form-dialog/formSchemas";
import { z } from "zod";

type PanelState = ReturnType<typeof useProductionBonusCheckoutPanelState>;

const checkoutSchema = z.object({ accountId: requiredChoice(), paymentDate: z.string() });

function ChosenDay({ row, t }: { row: PanelState["chosen"][number]; t: PanelState["t"] }) {
  return (
    <div className="flex justify-between gap-2 border-b px-3 py-2 text-sm">
      <div>
        <div className="font-medium">{row.workerName}</div>
        <div className="text-xs text-muted-foreground">
          {row.date} · {row.extra} {t("extraBales")}
        </div>
      </div>
      <strong className="tabular-nums">{usd(row.amount)}</strong>
    </div>
  );
}

export function ProductionBonusCheckoutPanelDialogSection({
  accountId,
  cashAccounts,
  chosen,
  confirmPay,
  pay,
  paymentDate,
  setAccountId,
  setConfirmPay,
  setPaymentDate,
  t,
  tooMany,
  total,
}: Pick<
  PanelState,
  | "accountId"
  | "cashAccounts"
  | "chosen"
  | "confirmPay"
  | "pay"
  | "paymentDate"
  | "setAccountId"
  | "setConfirmPay"
  | "setPaymentDate"
  | "t"
  | "tooMany"
  | "total"
>) {
  const form = useFormDialogForm(checkoutSchema, { accountId, paymentDate });
  return (
    <FormDialog
      open={confirmPay}
      onOpenChange={setConfirmPay}
      form={form}
      title={t("confirmTitle")}
      description={t("confirmHint")}
      resetValues={{ accountId, paymentDate }}
      onSubmit={(values) => {
        // The page keeps the account and date for the next payment.
        setAccountId(values.accountId);
        setPaymentDate(values.paymentDate);
        return pay.mutateAsync(values);
      }}
      pending={pay.isPending}
      submit={{
        disabled: !chosen.length || !isDate(form.watch("paymentDate")) || tooMany,
        label: [t("approvePay"), usd(total)].join(" "),
      }}
      cancel={{ label: t("cancel") }}
      otherErrors="caller"
      contentClassName="max-w-xl"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <FormAccountField
          control={form.control}
          name="accountId"
          label={t("payFrom")}
          options={cashAccounts.map((account) => ({ value: String(account.id), name: account.name }))}
          placeholder={t("chooseAccount")}
        />
        <FormTextField
          control={form.control}
          name="paymentDate"
          label={t("paymentDate")}
          inputProps={{ type: "date" }}
        />
      </div>
      <div className="max-h-[250px] overflow-y-auto rounded-lg border max-sm:max-h-none max-sm:overflow-visible">
        {chosen.map((row) => (
          <ChosenDay key={row.date + ":" + row.workerId} row={row} t={t} />
        ))}
      </div>
      <div className="flex justify-between text-base font-bold">
        <span>{t("total")}</span>
        <span>{usd(total)}</span>
      </div>
    </FormDialog>
  );
}

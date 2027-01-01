// Extracted from ./PostOffloadDialog.tsx
import { FACTORY_CHARGE_CURRENCIES } from "@shared/currencyCatalog";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog } from "@/i18n/catalog/factory-containers";
import { FormTextField, FormNumberField, FormSelectField } from "@/components/form-dialog/FormDialogFields";
import { type UseFormReturn } from "react-hook-form";
import { type usePostOffloadDialogState } from "./usePostOffloadDialogState";

type DialogState = ReturnType<typeof usePostOffloadDialogState>;

export function PostOffloadEditChargeFields({
  form,
  state,
}: {
  form: UseFormReturn<{
    description: string;
    amount: string;
    currencyCode: string;
    txDate: string;
    legacyRate: string;
  }>;
  state: DialogState;
}) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  const { editLedgerId, ledgerAccounts, setEditAmount, setEditCcy, setEditDesc, setEditLedgerId, setEditTxDate } =
    state;
  return (
    <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
      <FormTextField
        control={form.control}
        name="description"
        label={t("factory-containers.description")}
        onValueChange={setEditDesc}
        inputProps={{ placeholder: t("factory-containers.eGPortDuty") }}
        className="col-span-full"
      />
      <FormNumberField
        control={form.control}
        name="amount"
        label={t("factory-containers.amount")}
        onValueChange={setEditAmount}
        inputProps={{ step: "0.01", placeholder: "0.00" }}
      />
      <FormSelectField
        control={form.control}
        name="currencyCode"
        label={t("factory-containers.currency")}
        onValueChange={setEditCcy}
        options={FACTORY_CHARGE_CURRENCIES.map((code) => ({ value: code, label: code }))}
      />
      <div className="col-span-full space-y-1">
        <label className="text-sm font-medium">{t("factory-containers.accountOptional")}</label>
        <UnifiedAccountPicker
          options={[
            { value: "__none__", name: t("factory-containers.none") },
            ...ledgerAccounts
              .filter((a) => a.isPostingLeaf !== false)
              .map((a) => ({ value: String(a.id), name: String(a.name ?? "") })),
          ]}
          value={editLedgerId || "__none__"}
          selectedFallbackName={ledgerAccounts.find((a) => String(a.id) === editLedgerId)?.name?.toString()}
          onChange={(v) => setEditLedgerId(v === "__none__" ? "" : v)}
          placeholder={t("factory-containers.selectAccountOptional")}
        />
      </div>
      <FormTextField
        control={form.control}
        name="txDate"
        label={t("factory-containers.date")}
        onValueChange={setEditTxDate}
        inputProps={{ type: "date", className: "w-48" }}
        className="col-span-full"
      />
    </div>
  );
}

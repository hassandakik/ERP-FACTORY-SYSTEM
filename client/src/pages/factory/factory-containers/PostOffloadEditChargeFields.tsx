// Extracted from ./PostOffloadDialog.tsx
import { FACTORY_CHARGE_CURRENCIES } from "@shared/currencyCatalog";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { ApiListRow } from "@shared/apiTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog, factoryContainersText } from "@/i18n/catalog/factory-containers";

const DATE_INPUT = {
  type: "date",
  get "aria-label"() {
    return factoryContainersText("factory-containers.date");
  },
  className: "w-48",
} as const;

export function PostOffloadEditChargeFields({
  editDesc,
  setEditDesc,
  editAmount,
  setEditAmount,
  editCcy,
  setEditCcy,
  ledgerAccounts,
  editLedgerId,
  setEditLedgerId,
  editTxDate,
  setEditTxDate,
}: {
  editDesc: string;
  setEditDesc: Dispatch<SetStateAction<string>>;
  editAmount: string;
  setEditAmount: Dispatch<SetStateAction<string>>;
  editCcy: string;
  setEditCcy: Dispatch<SetStateAction<string>>;
  ledgerAccounts: ApiListRow[];
  editLedgerId: string;
  setEditLedgerId: Dispatch<SetStateAction<string>>;
  editTxDate: string;
  setEditTxDate: Dispatch<SetStateAction<string>>;
}) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  return (
    <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
      <DescriptionSection editDesc={editDesc} setEditDesc={setEditDesc} />
      <div className="space-y-1">
        <label className="text-sm font-medium">{t("factory-containers.amount")}</label>
        <NumericInput
          value={editAmount}
          onChange={(e) => setEditAmount(e.target.value)}
          step="0.01"
          placeholder="0.00"
        />
      </div>
      <div className="space-y-1">
        <label className="text-sm font-medium">{t("factory-containers.currency")}</label>
        <Select value={editCcy} onValueChange={setEditCcy}>
          <SelectTrigger aria-label={t("factory-containers.currency")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {FACTORY_CHARGE_CURRENCIES.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="col-span-2 space-y-1">
        <label className="text-sm font-medium">{t("factory-containers.accountOptional")}</label>
        <UnifiedAccountPicker
          options={[
            { value: "__none__", name: factoryContainersText("factory-containers.none") },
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
      <div className="col-span-2 space-y-1">
        <label className="text-sm font-medium">{t("factory-containers.date")}</label>
        <Input {...DATE_INPUT} value={editTxDate} onChange={(e) => setEditTxDate(e.target.value)} />
      </div>
    </div>
  );
}

function DescriptionSection({
  editDesc,
  setEditDesc,
}: {
  editDesc: string;
  setEditDesc: Dispatch<SetStateAction<string>>;
}) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  return (
    <div className="col-span-2 space-y-1">
      <label className="text-sm font-medium">{t("factory-containers.description")}</label>
      <Input
        value={editDesc}
        onChange={(e) => setEditDesc(e.target.value)}
        placeholder={t("factory-containers.eGPortDuty")}
      />
    </div>
  );
}

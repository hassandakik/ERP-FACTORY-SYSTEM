// Extracted from ./CostCenterHistorical.tsx
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MultiSelectFilter } from "@/pages/factory/productioncomparison/components/MultiSelectFilter";
import { MAX_BATCH, type Kind } from "./CostCenterHistoricalTypes";
import { useCostCenterHistoricalState } from "./useCostCenterHistoricalState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { financialCatalog } from "@/i18n/catalog/financial";

import { type Dispatch, type SetStateAction } from "react";

export function CostCenterHistoricalContent({
  accounts,
  from,
  invalidatePreview,
  isFactory,
  kind,
  limit,
  selectedAccounts,
  setFrom,
  setKind,
  setLimit,
  setSelectedAccounts,
  setTo,
  to,
}: Pick<
  ReturnType<typeof useCostCenterHistoricalState>,
  | "accounts"
  | "from"
  | "invalidatePreview"
  | "isFactory"
  | "kind"
  | "limit"
  | "selectedAccounts"
  | "setFrom"
  | "setKind"
  | "setLimit"
  | "setSelectedAccounts"
  | "setTo"
  | "to"
>) {
  const { t } = useModuleTranslation(financialCatalog);
  return (
    <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2">
      <div className="space-y-1">
        <Label htmlFor="historical-cc-source">{t("financial.historicalSource")}</Label>
        <Select
          value={kind}
          onValueChange={(v) => {
            invalidatePreview();
            setKind(v as Kind);
            setSelectedAccounts([]);
          }}
        >
          <SelectTrigger id="historical-cc-source" aria-label={t("financial.historicalSource")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="VOUCHER_ENTRY">{t("financial.postedExpenseVoucherLines")}</SelectItem>
            {isFactory && <SelectItem value="FACTORY_DAYBOOK">{t("financial.standaloneFactoryExpenses")}</SelectItem>}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="historical-cc-from">{t("financial.from")}</Label>
        <Input
          id="historical-cc-from"
          type="date"
          value={from}
          onChange={(e) => {
            invalidatePreview();
            setFrom(e.target.value);
          }}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="historical-cc-to">{t("financial.to")}</Label>
        <Input
          id="historical-cc-to"
          type="date"
          value={to}
          onChange={(e) => {
            invalidatePreview();
            setTo(e.target.value);
          }}
        />
      </div>
      <MaximumEntriesSection limit={limit} invalidatePreview={invalidatePreview} setLimit={setLimit} />
      {kind === "VOUCHER_ENTRY" && (
        <div className="space-y-1 sm:col-span-2">
          <Label>{t("financial.expenseLedgerAccountsOptional")}</Label>
          <MultiSelectFilter
            className="w-full"
            contentClassName="w-[min(28rem,90vw)]"
            testId="historical-cc-accounts"
            options={(accounts?.accounts || []).map((a) => ({
              value: String(a.id),
              label: a.code + " — " + a.name,
            }))}
            selected={selectedAccounts}
            onChange={(next) => {
              invalidatePreview();
              setSelectedAccounts(next);
            }}
            placeholder={t("financial.expenseAccounts")}
            allLabel={t("financial.allEligibleExpenseAccounts")}
          />
        </div>
      )}
    </div>
  );
}

function MaximumEntriesSection({
  limit,
  invalidatePreview,
  setLimit,
}: {
  limit: string;
  invalidatePreview: () => void;
  setLimit: Dispatch<SetStateAction<string>>;
}) {
  const { t } = useModuleTranslation(financialCatalog);
  return (
    <div className="space-y-1">
      <Label htmlFor="historical-cc-limit">{t("financial.maximumEntries110")}</Label>
      <NumericInput
        id="historical-cc-limit"
        min={1}
        max={MAX_BATCH}
        step={1}
        value={limit}
        onChange={(e) => {
          invalidatePreview();
          setLimit(e.target.value);
        }}
      />
    </div>
  );
}

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";
import type { AccountOption, SplitVoucherFormModel, Workspace } from "./useSplitVoucherForm";

export function SplitVoucherFields({ form, data }: { form: SplitVoucherFormModel; data: Workspace }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Label className="space-y-1">
        {t("vouchers.splitMode")}
        <select
          className="flex h-10 w-full rounded-md border bg-background px-3"
          value={form.mode}
          onChange={(e) => form.setMode(e.target.value === "scheduled" ? "scheduled" : "prepaid")}
        >
          <option value="prepaid">{t("vouchers.splitPrepaid")}</option>
          <option value="scheduled">{t("vouchers.splitScheduled")}</option>
        </select>
      </Label>
      <Label className="space-y-1">
        {t("vouchers.splitTotal")}
        <Input inputMode="decimal" value={form.total} onChange={(e) => form.setTotal(e.target.value)} />
      </Label>
      {form.mode === "prepaid" && (
        <Label className="space-y-1">
          {t("vouchers.splitPaymentDate")}
          <Input
            type="date"
            max={data.today}
            value={form.paymentDate || data.today}
            onChange={(e) => form.setPaymentDate(e.target.value)}
          />
        </Label>
      )}
      <Label className="space-y-1">
        {t("vouchers.splitStart")}
        <Input type="date" value={form.startDate} onChange={(e) => form.setStartDate(e.target.value)} />
      </Label>
      <Label className="space-y-1">
        {t("vouchers.splitEnd")}
        <Input
          type="date"
          min={form.startDate}
          value={form.endDate}
          onChange={(e) => form.setEndDate(e.target.value)}
        />
      </Label>
      <Label className="space-y-1">
        {t("vouchers.splitDescription")}
        <Input value={form.description} onChange={(e) => form.setDescription(e.target.value)} maxLength={500} />
      </Label>
      <SplitVoucherAccounts form={form} data={data} />
    </div>
  );
}
function SplitVoucherAccounts({ form, data }: { form: SplitVoucherFormModel; data: Workspace }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <>
      <AccountSelect
        label={t("vouchers.splitCash")}
        value={form.cash}
        onChange={form.setCash}
        options={[
          ...data.ledgers
            .filter((a) => ["Cash", "Bank"].includes(a.accountType ?? ""))
            .map((a) => ({ ...a, value: `ledger:${a.id}` })),
          ...data.banks.map((a) => ({ ...a, value: `bank:${a.id}` })),
        ]}
      />
      <AccountSelect
        label={t("vouchers.splitExpense")}
        value={form.expense}
        onChange={form.setExpense}
        options={data.ledgers
          .filter((a) => ["Expense", "Indirect Expense", "Direct Expense"].includes(a.accountType ?? ""))
          .map((a) => ({ ...a, value: String(a.id) }))}
      />
      {form.mode === "prepaid" && (
        <AccountSelect
          label={t("vouchers.splitAsset")}
          value={form.prepaid}
          onChange={form.setPrepaid}
          automatic
          options={data.ledgers.filter((a) => a.accountType === "Asset").map((a) => ({ ...a, value: String(a.id) }))}
        />
      )}
    </>
  );
}
function AccountSelect({
  label,
  value,
  onChange,
  options,
  automatic = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: (AccountOption & { value: string })[];
  automatic?: boolean;
}) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <Label className="space-y-1">
      {label}
      <select
        className="flex h-10 w-full rounded-md border bg-background px-3"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">{t("vouchers.splitSelectAccount")}</option>
        {automatic && <option value="auto">{t("vouchers.splitAutoPrepaidAccount")}</option>}
        {options.map((account) => (
          <option key={account.value} value={account.value}>
            {account.code} · {account.name}
          </option>
        ))}
      </select>
    </Label>
  );
}

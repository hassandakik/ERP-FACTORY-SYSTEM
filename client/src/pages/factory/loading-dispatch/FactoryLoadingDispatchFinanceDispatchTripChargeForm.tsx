// Extracted from ./FactoryLoadingDispatchFinance.tsx to keep that module under the source-size cap.
import type { FormEvent, Dispatch, SetStateAction } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useFactoryLoadingDispatchFinanceState, type Kind } from "./useFactoryLoadingDispatchFinanceState";
import { SelectContent, SelectItem, SelectTrigger, SelectValue, Select } from "@/components/ui/select";
import { FactoryLoadingDispatchLedgerAccountPicker } from "./FactoryLoadingDispatchLedgerAccountPicker";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

export function FactoryLoadingDispatchFinanceDispatchTripChargeForm({
  busy,
  editingId,
  form,
  mainAccounts,
  offsetAccounts,
  save,
  setEditingId,
  setForm,
  setFormOpen,
  validForm,
}: Pick<
  ReturnType<typeof useFactoryLoadingDispatchFinanceState>,
  | "busy"
  | "editingId"
  | "form"
  | "mainAccounts"
  | "offsetAccounts"
  | "save"
  | "setEditingId"
  | "setForm"
  | "setFormOpen"
  | "validForm"
>) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <form
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (validForm && !busy) save.mutate(form);
      }}
      className="space-y-3 rounded-lg border p-3"
      data-testid="dispatch-trip-charge-form"
    >
      <p className="text-sm font-semibold">
        {editingId ? t("factory-loading.editCharge") : t("factory-loading.addCharge")}
      </p>
      <div className="space-y-1">
        <Label htmlFor="dispatch-charge-kind">{t("factory-loading.chargeType")}</Label>
        <Select
          value={form.kind}
          onValueChange={(v) =>
            setForm({
              ...form,
              kind: v as Kind,
              ledgerAccountId: "",
              offsetLedgerAccountId: "",
            })
          }
        >
          <SelectTrigger id="dispatch-charge-kind" className="h-9 w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="BILLABLE">{t("factory-loading.customerBillableCharge")}</SelectItem>
            <SelectItem value="INTERNAL">{t("factory-loading.internalExpenseNotBilled")}</SelectItem>
            <SelectItem value="DISCOUNT">{t("factory-loading.customerDiscount")}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="dispatch-charge-name">{t("factory-loading.chargeName")}</Label>
        <Input
          id="dispatch-charge-name"
          maxLength={160}
          required
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          placeholder={t("factory-loading.transportFreightHandling")}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="dispatch-charge-amount">{t("factory-loading.amountUsd")}</Label>
        <Input
          id="dispatch-charge-amount"
          required
          inputMode="decimal"
          placeholder="0.00"
          value={form.amount}
          onChange={(e) => setForm({ ...form, amount: e.target.value })}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="dispatch-charge-account">{t("factory-loading.ledgerAccount")}</Label>
        <FactoryLoadingDispatchLedgerAccountPicker
          id="dispatch-charge-account"
          accounts={mainAccounts}
          value={form.ledgerAccountId}
          onChange={(value) => setForm({ ...form, ledgerAccountId: value })}
        />
      </div>
      {form.kind === "INTERNAL" && (
        <div className="space-y-1">
          <Label htmlFor="dispatch-charge-offset">{t("factory-loading.payableOffsetAccount")}</Label>
          <FactoryLoadingDispatchLedgerAccountPicker
            id="dispatch-charge-offset"
            accounts={offsetAccounts.filter((account) => String(account.id) !== form.ledgerAccountId)}
            value={form.offsetLedgerAccountId}
            onChange={(value) => setForm({ ...form, offsetLedgerAccountId: value })}
            placeholder={t("factory-loading.searchOffsetAccount")}
          />
        </div>
      )}
      <div className="space-y-1">
        <Label htmlFor="dispatch-charge-notes">{t("factory-loading.notesOptional")}</Label>
        <Textarea
          id="dispatch-charge-notes"
          rows={2}
          maxLength={1000}
          value={form.notes}
          onChange={(e) => setForm({ ...form, notes: e.target.value })}
        />
      </div>
      <div className="flex justify-end gap-2">
        <CancelButton busy={busy} setFormOpen={setFormOpen} setEditingId={setEditingId} />
        <Button type="submit" size="sm" disabled={!validForm || busy}>
          {save.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}
          {t("factory-loading.saveCharge")}
        </Button>
      </div>
    </form>
  );
}

function CancelButton({
  busy,
  setFormOpen,
  setEditingId,
}: {
  busy: boolean;
  setFormOpen: Dispatch<SetStateAction<boolean>>;
  setEditingId: Dispatch<SetStateAction<number | null>>;
}) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={busy}
      onClick={() => {
        setFormOpen(false);
        setEditingId(null);
      }}
    >
      {t("factory-loading.cancel")}
    </Button>
  );
}

// Extracted from ./FactoryInvoiceChargesCard.tsx
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { FactoryInvoiceDetailPageModel } from "./FactoryInvoiceDetailPageModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

/** Name, amount, type and ledger inputs of the add-charge form. */
export function FactoryInvoiceAddChargeFields({
  m,
  postingAccounts,
}: {
  m: FactoryInvoiceDetailPageModel;
  postingAccounts: Array<{ id: number; name: string }>;
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <>
      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-2">
        <Input
          placeholder={t("factory-sales.chargeName2")}
          value={m.newChargeName}
          onChange={(e) => m.setNewChargeName(e.target.value)}
          className="text-sm"
          data-testid="input-new-charge-name"
        />
        <NumericInput
          placeholder={t("factory-sales.amount")}
          value={m.newChargeAmount}
          onChange={(e) => m.setNewChargeAmount(e.target.value)}
          className="text-sm font-mono"
          data-testid="input-new-charge-amount"
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Select value={m.newChargeType} onValueChange={m.setNewChargeType}>
          <SelectTrigger className="text-sm" aria-label={t("factory-sales.type")} data-testid="select-new-charge-type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="FREIGHT">{t("factory-sales.freight")}</SelectItem>
            <SelectItem value="CLEARANCE">{t("factory-sales.clearance")}</SelectItem>
            <SelectItem value="OTHER">{t("factory-sales.other")}</SelectItem>
          </SelectContent>
        </Select>
        <UnifiedAccountPicker
          options={postingAccounts.map((account) => ({ value: String(account.id), name: account.name }))}
          value={m.newChargeLedgerId}
          onChange={m.setNewChargeLedgerId}
          placeholder={t("factory-sales.ledgerAccount")}
          testId={"select-new-charge-ledger"}
          className="text-sm"
        />
      </div>
    </>
  );
}

/** Save and cancel buttons of the add-charge form. */
export function FactoryInvoiceAddChargeActions({ m }: { m: FactoryInvoiceDetailPageModel }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="flex items-center gap-2">
      <Button
        size="sm"
        variant="default"
        disabled={
          m.addChargeMutation.isPending || !m.newChargeName.trim() || !m.newChargeAmount || !m.newChargeLedgerId
        }
        onClick={() => {
          const amt = parseFloat(m.newChargeAmount);
          if (isNaN(amt) || amt <= 0) return;
          m.addChargeMutation.mutate({
            name: m.newChargeName.trim(),
            amount: amt,
            chargeType: m.newChargeType,
            ledgerAccountId: m.newChargeLedgerId ? parseInt(m.newChargeLedgerId) : null,
          });
        }}
        data-testid="button-save-new-charge"
      >
        {m.addChargeMutation.isPending ? t("factory-sales.saving2") : t("factory-sales.saveCharge")}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => {
          m.setShowAddCharge(false);
          m.setNewChargeName("");
          m.setNewChargeAmount("");
          m.setNewChargeType("FREIGHT");
          m.setNewChargeLedgerId("");
        }}
        data-testid="button-cancel-new-charge"
      >
        {t("factory-sales.cancel")}
      </Button>
    </div>
  );
}

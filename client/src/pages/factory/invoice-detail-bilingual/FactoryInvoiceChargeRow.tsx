// One freight/other charge row of the invoice charges card: amount and ledger-account editors.
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import { Badge } from "@/components/ui/badge";
import { Pencil, Trash2 } from "lucide-react";
import { confirmAction } from "@/components/ConfirmHost";
import type { FactoryInvoiceDetailPageModel, FactoryInvoiceView } from "./FactoryInvoiceDetailPageModel";
import { labelled } from "../shared/factoryA11yProps";
import { formatNumber } from "@/lib/format/numbers";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

type InvoiceCharge = FactoryInvoiceView["freightCharges"][number];
type ChargePartProps = { m: FactoryInvoiceDetailPageModel; charge: InvoiceCharge };
export type PostingAccount = { id: number; name: string };

export function FactoryInvoiceChargeRow({
  m,
  v,
  charge,
  idx,
  postingAccounts,
}: ChargePartProps & { v: FactoryInvoiceView; idx: number; postingAccounts: PostingAccount[] }) {
  const linkedAccount = m.ledgerAccounts.find((a) => a.id === charge.ledgerAccountId);
  const isEditingLedger = m.editingChargeLedger === charge.id;
  const isEditingAmount = m.editingChargeAmount === charge.id;
  return (
    <div className="space-y-1" data-testid={`row-charge-${idx}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm">{charge.name}</span>
        {isEditingAmount ? (
          <ChargeAmountEditor m={m} charge={charge} />
        ) : (
          <ChargeAmountDisplay m={m} v={v} charge={charge} />
        )}
      </div>
      {isEditingLedger ? (
        <ChargeLedgerEditor m={m} charge={charge} postingAccounts={postingAccounts} />
      ) : (
        <ChargeLedgerLink m={m} charge={charge} linkedAccount={linkedAccount} />
      )}
    </div>
  );
}

function ChargeAmountEditor({ m, charge }: ChargePartProps) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="flex items-center gap-1 print:hidden">
      <NumericInput
        className="h-7 w-28 text-xs text-end font-mono"
        value={m.chargeAmountInput}
        onChange={(e) => m.setChargeAmountInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            const val = parseFloat(m.chargeAmountInput);
            if (!isNaN(val) && val >= 0) m.updateChargeAmountMutation.mutate({ chargeId: charge.id, amount: val });
          }
          if (e.key === "Escape") {
            m.setEditingChargeAmount(null);
            m.setChargeAmountInput("");
          }
        }}
        autoFocus
        {...labelled(t("factory-sales.amount"), `input-charge-amount-${charge.id}`)}
      />
      <Button
        size="sm"
        variant="default"
        className="h-7 text-xs px-2"
        disabled={m.updateChargeAmountMutation.isPending}
        onClick={() => {
          const val = parseFloat(m.chargeAmountInput);
          if (!isNaN(val) && val >= 0) m.updateChargeAmountMutation.mutate({ chargeId: charge.id, amount: val });
        }}
        data-testid={`button-save-charge-amount-${charge.id}`}
      >
        {t("factory-sales.save")}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className="h-7 text-xs px-2"
        onClick={() => {
          m.setEditingChargeAmount(null);
          m.setChargeAmountInput("");
        }}
        data-testid={`button-cancel-charge-amount-${charge.id}`}
      >
        {t("factory-sales.cancel")}
      </Button>
    </div>
  );
}

function ChargeAmountDisplay({ m, v, charge }: ChargePartProps & { v: FactoryInvoiceView }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const canEditAmount = m.canChange && v.isFinalized && !!charge.voucherId;
  return (
    <div className="flex items-center gap-1">
      <span className="font-mono text-sm" data-testid={`text-charge-amount-${charge.id}`}>
        {formatNumber(Number(charge.amount || 0), {
          minimumFractionDigits: 0,
          maximumFractionDigits: 2,
        })}
      </span>
      {canEditAmount && (
        <Button
          size="icon"
          variant="ghost"
          className="h-6 w-6 print:hidden"
          onClick={() => {
            m.setEditingChargeAmount(charge.id);
            m.setChargeAmountInput(charge.amount);
          }}
          {...labelled(t("factory-sales.edit"), `button-edit-charge-amount-${charge.id}`)}
        >
          <Pencil className="h-3 w-3" />
        </Button>
      )}
      {v.isFinalized && m.canChange && (
        <Button
          size="icon"
          variant="ghost"
          className="h-6 w-6 print:hidden text-destructive"
          aria-label={t("factory-sales.deleteCharge", { name: String(charge.name) })}
          title={t("factory-sales.deleteCharge2")}
          disabled={m.deleteChargeMutation.isPending}
          onClick={voidAsync(async () => {
            if (
              await confirmAction({
                title: t("factory-sales.deleteCharge3"),
                description: t("factory-sales.thisRemovesTheCharge"),
                confirmText: t("factory-sales.deleteCharge2"),
                tone: "destructive",
                details: [
                  { label: t("factory-sales.charge"), value: charge.name },
                  { label: t("factory-sales.amount"), value: charge.amount },
                ],
              })
            )
              m.deleteChargeMutation.mutate(charge.id);
          })}
          data-testid={`button-delete-charge-${charge.id}`}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      )}
    </div>
  );
}

function ChargeLedgerEditor({ m, charge, postingAccounts }: ChargePartProps & { postingAccounts: PostingAccount[] }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="flex items-center gap-2 print:hidden">
      <UnifiedAccountPicker
        options={postingAccounts.map((account) => ({
          value: String(account.id),
          name: account.name,
        }))}
        value={String(charge.ledgerAccountId ?? "")}
        selectedFallbackName={m.ledgerAccounts.find((account) => account.id === charge.ledgerAccountId)?.name}
        onChange={(val) =>
          m.updateChargeLedgerMutation.mutate({
            chargeId: charge.id,
            ledgerAccountId: val ? parseInt(val) : null,
          })
        }
        placeholder={t("factory-sales.selectLedgerAccount")}
        testId={`select-charge-ledger-${charge.id}`}
        className={"h-8 text-xs flex-1"}
      />
      <Button
        size="sm"
        variant="ghost"
        onClick={() => m.setEditingChargeLedger(null)}
        data-testid={`button-cancel-charge-ledger-${charge.id}`}
      >
        {t("factory-sales.cancel")}
      </Button>
    </div>
  );
}

function ChargeLedgerLink({
  m,
  charge,
  linkedAccount,
}: ChargePartProps & { linkedAccount: FactoryInvoiceDetailPageModel["ledgerAccounts"][number] | undefined }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="flex items-center gap-2 print:hidden">
      {linkedAccount ? (
        <Badge variant="secondary" className="text-xs">
          {linkedAccount.name}
        </Badge>
      ) : (
        <span className="text-xs text-warning-soft-foreground font-medium">
          {t("factory-sales.noLedgerAccountNot")}
        </span>
      )}
      <Button
        size="sm"
        variant="ghost"
        className="h-6 text-xs px-2"
        onClick={() => m.setEditingChargeLedger(charge.id)}
        disabled={!m.canChange}
        title={m.recordChanges.reason ?? undefined}
        data-testid={`button-edit-charge-ledger-${charge.id}`}
      >
        <Pencil className="h-3 w-3 me-1" />
        {t("factory-sales.link")}
      </Button>
    </div>
  );
}

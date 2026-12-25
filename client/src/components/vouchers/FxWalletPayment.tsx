/**
 * FX agent EUR wallet presentation for the Payment voucher: the wallet source
 * card that replaces the regular Pay From summary, and the payout section
 * (USD exchange or direct EUR supplier payment). Extracted from
 * PaymentReceiptTab.tsx; the parent owns all state and validation.
 */
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog, VouchersMessage } from "@/i18n/catalog/vouchers";

export type FxWalletSummary = {
  wallet: { id: number; ledgerAccountId: number; accountName: string };
  state: { eur: string; usd: string; totalBookUsd: string };
  synchronized: boolean;
};

export function FxWalletSourceCard({
  accountName,
  eurAvailable,
  onChange,
}: {
  accountName: string;
  eurAvailable: string;
  onChange: () => void;
}) {
  const { t, tNode } = useModuleTranslation(vouchersCatalog);
  return (
    <div className="rounded-lg border bg-muted/20 px-4 py-3 space-y-1" data-testid="fx-payment-source">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold">{tNode("vouchers.payEurWallet", { accountName })}</p>
        <Button type="button" variant="outline" size="sm" onClick={onChange}>
          {t("vouchers.change")}
        </Button>
      </div>
      <p className="font-mono text-sm">
        {tNode("vouchers.eurAvailable", {
          eurAvailable: formatNumber(Number(eurAvailable), { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
        })}
      </p>
    </div>
  );
}
export function FxWalletPaymentSection({
  fxWallet,
  directEurPayment,
  showPayoutToggle,
  fxPayoutCurrency,
  fxPaymentRate,
  fxRateValue,
  fxEurRequired,
  fxSupplierEurBalance,
  fxSupplierEurBasis,
  fxSupplierBalanceLoading,
  fxUnsupportedEntries,
  total,
  onFxPaymentRateChange,
  onFxPayoutCurrencyChange,
}: {
  fxWallet: FxWalletSummary;
  directEurPayment: boolean;
  showPayoutToggle: boolean;
  fxPayoutCurrency?: "EUR" | "USD";
  fxPaymentRate?: string;
  fxRateValue: number;
  fxEurRequired: number;
  fxSupplierEurBalance: number | null;
  fxSupplierEurBasis?: "broker-statement" | "native-ledger" | null;
  fxSupplierBalanceLoading?: boolean;
  fxUnsupportedEntries: boolean;
  total: number;
  onFxPaymentRateChange?: (value: string) => void;
  onFxPayoutCurrencyChange?: (currency: "EUR" | "USD") => void;
}) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const renderButton = () => (
    <div className="flex gap-2 flex-wrap">
      <Button
        type="button"
        size="sm"
        variant={directEurPayment ? "default" : "outline"}
        disabled={
          fxSupplierBalanceLoading ||
          fxSupplierEurBalance === null ||
          (fxSupplierEurBasis !== "native-ledger" && fxSupplierEurBalance <= 0)
        }
        onClick={() => onFxPayoutCurrencyChange?.("EUR")}
        data-testid="fx-pay-eur"
      >
        {t("vouchers.payEurDirectly")}
      </Button>
      <Button
        type="button"
        size="sm"
        variant={!directEurPayment ? "default" : "outline"}
        onClick={() => onFxPayoutCurrencyChange?.("USD")}
        data-testid="fx-pay-usd"
      >
        {t("vouchers.payUsdExchange")}
      </Button>
    </div>
  );
  return (
    <section className="space-y-3 rounded-lg border border-primary/30 bg-muted/20 p-4" data-testid="fx-payment-voucher">
      <div>
        <h4 className="text-sm font-semibold">
          {directEurPayment ? t("vouchers.directEurSupplier") : t("vouchers.fxAgentPayment")}
        </h4>
      </div>
      {showPayoutToggle && renderButton()}
      {fxSupplierBalanceLoading && <p className="text-sm text-muted-foreground">{t("vouchers.loadingSupplierEur")}</p>}
      {fxSupplierEurBalance !== null && fxSupplierEurBalance > 0 && (
        <p className="text-sm text-muted-foreground" data-testid="fx-supplier-eur-balance">
          {fxSupplierEurBasis === "broker-statement"
            ? `${t("vouchers.brokerEurSettlement")} `
            : `${t("vouchers.supplierEurPayable")} `}
          EUR {fxSupplierEurBalance.toFixed(2)}
        </p>
      )}
      {directEurPayment ? (
        <p className="text-sm" data-testid="fx-direct-eur-details">
          {t("vouchers.enterEurAmountBelow")}
        </p>
      ) : (
        <>
          <label className="block text-sm font-medium" htmlFor="fx-voucher-rate">
            {t("vouchers.agreedPaymentRateUsd")}
          </label>
          <NumericInput
            id="fx-voucher-rate"
            min="0"
            step="any"
            placeholder="e.g. 1.14"
            value={fxPaymentRate}
            onChange={(event) => onFxPaymentRateChange?.(event.target.value)}
          />
        </>
      )}
      {total > 0 && (directEurPayment || fxRateValue > 0) && (
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <p className="text-xs text-muted-foreground">{t("vouchers.recipientReceives")}</p>
            <p className="font-mono font-semibold">
              {fxPayoutCurrency} {total.toFixed(2)}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{t("vouchers.agentEurDeduction")}</p>
            <p className="font-mono font-semibold">
              EUR {formatNumber(fxEurRequired, { minimumFractionDigits: 2, maximumFractionDigits: 6 })}
            </p>
          </div>
        </div>
      )}
      {!fxWallet.synchronized && <p className="text-sm text-destructive">{t("vouchers.ledgerMismatch")}</p>}
      {fxEurRequired > Number(fxWallet.state.eur) && (
        <p className="text-sm text-destructive">{t("vouchers.insufficientEurHeld")}</p>
      )}
      {directEuroPayment(directEurPayment, fxSupplierEurBalance, total, fxSupplierEurBasis)}
      {fxUnsupportedEntries && <p className="text-sm text-destructive">{t("vouchers.useOneFactory")}</p>}
    </section>
  );
}

function directEuroPayment(
  directEurPayment: boolean,
  fxSupplierEurBalance: number | null,
  total: number,
  fxSupplierEurBasis: "broker-statement" | "native-ledger" | null | undefined
) {
  return (
    directEurPayment &&
    fxSupplierEurBalance !== null &&
    total > fxSupplierEurBalance &&
    (fxSupplierEurBasis === "native-ledger" ? (
      <p className="text-sm text-warning-soft-foreground" role="status">
        <VouchersMessage k="vouchers.eurRemainSupplier" params={{ value: (total - fxSupplierEurBalance).toFixed(2) }} />
      </p>
    ) : (
      <p className="text-sm text-destructive">
        <VouchersMessage k="vouchers.amountExceeds" />
      </p>
    ))
  );
}

// Extracted from ./FactoryFxAgentWalletCardView.tsx
import { formatFixed } from "@/lib/format";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import { confirmAction } from "@/components/ConfirmHost";
import { SelectContent, SelectItem, SelectTrigger, SelectValue, Select } from "@/components/ui/select";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { useFactoryFxAgentWalletCardState } from "./useFactoryFxAgentWalletCardState";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog, factoryBooksText } from "@/i18n/catalog/factory-books";

export function FactoryFxAgentWalletForms({
  usdAmount,
  setUsdAmount,
  convertRate,
  setConvertRate,
  write,
  active,
  notes,
  eurAmount,
  setEurAmount,
  settleRate,
  setSettleRate,
  targetKind,
  setTargetKind,
  setTargetId,
  targetId,
  data,
}: {
  usdAmount: string;
  setUsdAmount: Dispatch<SetStateAction<string>>;
  convertRate: string;
  setConvertRate: Dispatch<SetStateAction<string>>;
  write: ReturnType<typeof useFactoryFxAgentWalletCardState>["write"];
  active: ReturnType<typeof useFactoryFxAgentWalletCardState>["active"];
  notes: string;
  eurAmount: string;
  setEurAmount: Dispatch<SetStateAction<string>>;
  settleRate: string;
  setSettleRate: Dispatch<SetStateAction<string>>;
  targetKind: "factorySupplier" | "ledger";
  setTargetKind: Dispatch<SetStateAction<"factorySupplier" | "ledger">>;
  setTargetId: Dispatch<SetStateAction<string>>;
  targetId: string;
  data: ReturnType<typeof useFactoryFxAgentWalletCardState>["data"];
}) {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <section className="space-y-2 border rounded-lg p-3">
        <h4 className="text-sm font-semibold">{t("factory-books.convertAgentUsdBalance")}</h4>
        <label className="text-xs" htmlFor="fx-agent-usd">
          {t("factory-books.usdToConvert")}
        </label>
        <NumericInputSection usdAmount={usdAmount} setUsdAmount={setUsdAmount} />
        <label className="text-xs" htmlFor="fx-agent-convert-rate">
          {t("factory-books.agreedRateUsdPer")}
        </label>
        <NumericInput
          id="fx-agent-convert-rate"
          min="0"
          step="any"
          placeholder="e.g. 1.1115"
          value={convertRate}
          onChange={(e) => setConvertRate(e.target.value)}
        />
        <p className="text-sm font-mono">
          {Number(convertRate) > 0 && Number(usdAmount) > 0
            ? `EUR ${formatFixed(Number(usdAmount) / Number(convertRate))}`
            : t("factory-books.enterTheConversionDetails")}
        </p>
        <Button
          size="sm"
          disabled={write.isPending || !(Number(usdAmount) > 0) || !(Number(convertRate) > 0)}
          onClick={() =>
            write.mutate({
              path: "/api/factory/fx-agent-wallets/" + active.wallet.id + "/convert",
              posts: true,
              body: {
                usdAmount,
                rateUsdPerEur: convertRate,
                narration: notes,
              },
            })
          }
        >
          {t("factory-books.convertUsdEur")}
        </Button>
      </section>
      <section className="space-y-2 border rounded-lg p-3">
        <h4 className="text-sm font-semibold">{t("factory-books.payAUsdBeneficiary")}</h4>
        <label className="text-xs" htmlFor="fx-agent-eur">
          {t("factory-books.eurToUse")}
        </label>
        <NumericInput
          id="fx-agent-eur"
          min="0"
          step="0.01"
          value={eurAmount}
          onChange={(e) => setEurAmount(e.target.value)}
        />
        <label className="text-xs" htmlFor="fx-agent-settle-rate">
          {t("factory-books.agreedPaymentRateUsd")}
        </label>
        <NumericInput
          id="fx-agent-settle-rate"
          min="0"
          step="any"
          placeholder="e.g. 1.14"
          value={settleRate}
          onChange={(e) => setSettleRate(e.target.value)}
        />
        <p className="text-sm font-mono">
          {Number(settleRate) > 0 && Number(eurAmount) > 0
            ? t("factory-books.supplierReceivesUsd", {
                value: String(formatFixed(Number(eurAmount) * Number(settleRate))),
              })
            : t("factory-books.enterThePaymentDetails")}
        </p>
        <Select
          value={targetKind}
          onValueChange={(v) => {
            setTargetKind(v as "factorySupplier" | "ledger");
            setTargetId("");
          }}
        >
          <SelectTrigger className="w-full h-10 text-sm" aria-label={t("factory-books.usdRecipientType")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="factorySupplier">{t("factory-books.factorySupplier")}</SelectItem>
            <SelectItem value="ledger">{t("factory-books.ledgerAccount")}</SelectItem>
          </SelectContent>
        </Select>
        <UnifiedAccountPicker
          value={targetId || "__none__"}
          onChange={(v) => setTargetId(v === "__none__" ? "" : v)}
          options={[
            { value: "__none__", name: factoryBooksText("factory-books.chooseUsdRecipient") },
            ...(targetKind === "factorySupplier" ? data?.factorySuppliers || [] : data?.candidates || [])
              .filter((a) => targetKind !== "ledger" || a.id !== active.wallet.ledgerAccountId)
              .map((a) => ({ value: String(a.id), name: a.name })),
          ]}
          placeholder={t("factory-books.chooseUsdRecipient")}
          ariaLabel={t("factory-books.usdRecipient")}
          className="h-10"
        />
        <Button
          size="sm"
          disabled={
            write.isPending ||
            !targetId ||
            !(Number(eurAmount) > 0) ||
            Number(eurAmount) > Number(active.state.eur) ||
            !(Number(settleRate) > 0)
          }
          onClick={voidAsync(async () => {
            if (
              await confirmAction({
                title: t("factory-books.payTheSelectedUsd"),
                description: t("factory-books.theQuotedEurAnd"),
                confirmText: t("factory-books.payAndPost"),
                tone: "warning",
              })
            ) {
              write.mutate({
                path: "/api/factory/fx-agent-wallets/" + active.wallet.id + "/settle",
                posts: true,
                body: {
                  eurAmount,
                  rateUsdPerEur: settleRate,
                  targetKind,
                  targetId: Number(targetId),
                  narration: notes,
                },
              });
            }
          })}
        >
          {t("factory-books.postUsdPayment")}
        </Button>
      </section>
    </div>
  );
}

function NumericInputSection({
  usdAmount,
  setUsdAmount,
}: {
  usdAmount: string;
  setUsdAmount: Dispatch<SetStateAction<string>>;
}) {
  return (
    <NumericInput
      id="fx-agent-usd"
      min="0"
      step="0.01"
      value={usdAmount}
      onChange={(e) => setUsdAmount(e.target.value)}
    />
  );
}

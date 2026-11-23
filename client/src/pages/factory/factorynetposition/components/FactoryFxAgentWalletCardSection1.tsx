// Extracted from ./FactoryFxAgentWalletCardView.tsx
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { confirmAction } from "@/components/ConfirmHost";
import { fmt } from "./useFactoryFxAgentWalletCardState";
import { SelectContent, SelectItem, SelectTrigger, SelectValue, Select } from "@/components/ui/select";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { useFactoryFxAgentWalletCardState } from "./useFactoryFxAgentWalletCardState";

export function FactoryFxAgentWalletCardSection1({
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
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <section className="space-y-2 border rounded-lg p-3">
        <h4 className="text-sm font-semibold">Convert agent USD balance to EUR</h4>
        <label className="text-xs" htmlFor="fx-agent-usd">
          USD to convert
        </label>
        <Input
          id="fx-agent-usd"
          type="number"
          min="0"
          step="0.01"
          value={usdAmount}
          onChange={(e) => setUsdAmount(e.target.value)}
        />
        <label className="text-xs" htmlFor="fx-agent-convert-rate">
          Agreed rate: USD per 1 EUR
        </label>
        <Input
          id="fx-agent-convert-rate"
          type="number"
          min="0"
          step="any"
          placeholder="e.g. 1.1115"
          value={convertRate}
          onChange={(e) => setConvertRate(e.target.value)}
        />
        <p className="text-sm font-mono">
          {Number(convertRate) > 0 && Number(usdAmount) > 0
            ? "EUR " + fmt(Number(usdAmount) / Number(convertRate))
            : "Enter the conversion details"}
        </p>
        <Button
          size="sm"
          disabled={write.isPending || !(Number(usdAmount) > 0) || !(Number(convertRate) > 0)}
          onClick={() =>
            write.mutate({
              path: "/api/factory/fx-agent-wallets/" + active.wallet.id + "/convert",
              body: {
                usdAmount,
                rateUsdPerEur: convertRate,
                requestKey: crypto.randomUUID(),
                narration: notes,
              },
            })
          }
        >
          Convert USD → EUR
        </Button>
      </section>
      <section className="space-y-2 border rounded-lg p-3">
        <h4 className="text-sm font-semibold">Pay a USD beneficiary from agent EUR</h4>
        <label className="text-xs" htmlFor="fx-agent-eur">
          EUR to use
        </label>
        <Input
          id="fx-agent-eur"
          type="number"
          min="0"
          step="0.01"
          value={eurAmount}
          onChange={(e) => setEurAmount(e.target.value)}
        />
        <label className="text-xs" htmlFor="fx-agent-settle-rate">
          Agreed payment rate: USD per 1 EUR
        </label>
        <Input
          id="fx-agent-settle-rate"
          type="number"
          min="0"
          step="any"
          placeholder="e.g. 1.14"
          value={settleRate}
          onChange={(e) => setSettleRate(e.target.value)}
        />
        <p className="text-sm font-mono">
          {Number(settleRate) > 0 && Number(eurAmount) > 0
            ? "Supplier receives USD " + fmt(Number(eurAmount) * Number(settleRate))
            : "Enter the payment details"}
        </p>
        <Select
          value={targetKind}
          onValueChange={(v) => {
            setTargetKind(v as "factorySupplier" | "ledger");
            setTargetId("");
          }}
        >
          <SelectTrigger className="w-full h-10 text-sm" aria-label="USD recipient type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="factorySupplier">Factory supplier</SelectItem>
            <SelectItem value="ledger">Ledger account</SelectItem>
          </SelectContent>
        </Select>
        <UnifiedAccountPicker
          value={targetId || "__none__"}
          onChange={(v) => setTargetId(v === "__none__" ? "" : v)}
          options={[
            { value: "__none__", name: "Choose USD recipient" },
            ...(targetKind === "factorySupplier" ? data?.factorySuppliers || [] : data?.candidates || [])
              .filter((a) => targetKind !== "ledger" || a.id !== active.wallet.ledgerAccountId)
              .map((a) => ({ value: String(a.id), name: a.name })),
          ]}
          placeholder="Choose USD recipient"
          ariaLabel="USD recipient"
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
          onClick={async () => {
            if (
              await confirmAction({
                title: "Pay the selected USD beneficiary?",
                description: "The quoted EUR and exchange rate will be used. This will post a journal.",
                confirmText: "Pay and post",
                tone: "warning",
              })
            ) {
              write.mutate({
                path: "/api/factory/fx-agent-wallets/" + active.wallet.id + "/settle",
                body: {
                  eurAmount,
                  rateUsdPerEur: settleRate,
                  targetKind,
                  targetId: Number(targetId),
                  requestKey: crypto.randomUUID(),
                  narration: notes,
                },
              });
            }
          }}
        >
          Post USD payment
        </Button>
      </section>
    </div>
  );
}

// Extracted from ./FactoryFinancialSnapshot.tsx
import { Truck, UserRound, Wallet } from "lucide-react";
import { KpiCard } from "./components/KpiCard";
import { SectionHeader } from "./components/SectionHeader";
import { PinnedAccountsCard } from "./PinnedAccountsCard";
import type { FactoryFinancialSnapshotPageModel } from "./FactoryFinancialSnapshotPageModel";

const cashTone = (balance: number) =>
  balance >= 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground";
const balanceTone = (balance: number) =>
  balance >= 0 ? "text-success-soft-foreground" : "text-warning-soft-foreground";

export function FactoryFinancialSnapshotAccounts({ m }: { m: FactoryFinancialSnapshotPageModel }) {
  // Local alias keeps TypeScript's narrowing of computed.
  const { computed } = m;
  return (
    <div>
      <SectionHeader title="Accounts & Finance" color="var(--factory-color-500)" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {m.isLoading || !computed ? (
          <>
            <KpiCard icon={Wallet} title="Cash & Bank" value="—" color="green" loading />
            <KpiCard icon={UserRound} title="Agent Accounts" value="—" color="amber" loading />
            <KpiCard icon={Truck} title="Freight / Embassy / Shipping" value="—" color="amber" loading />
          </>
        ) : (
          <>
            <PinnedAccountsCard
              m={m}
              cardKey="cashbank"
              group={computed.cashBank}
              icon={Wallet}
              title="Cash & Bank"
              empty="Click + to add cash & bank accounts"
              signed
              tone={cashTone}
              expanded={m.cashBankExpanded}
              onToggle={() => m.setCashBankExpanded((v) => !v)}
            />
            <PinnedAccountsCard
              m={m}
              cardKey="agent"
              group={computed.agents}
              icon={UserRound}
              title="Agent Accounts"
              empty="Click + to add agent accounts"
              hint={computed.agents.net >= 0 ? "Net receivable" : "Net payable"}
              tone={balanceTone}
              expanded={m.agentExpanded}
              onToggle={() => m.setAgentExpanded((v) => !v)}
            />
            <PinnedAccountsCard
              m={m}
              cardKey="freight"
              group={computed.freight}
              icon={Truck}
              title="Freight / Embassy / Shipping"
              empty="Click + to add freight/embassy accounts"
              hint={computed.freight.net >= 0 ? "Net asset" : "Net payable"}
              tone={balanceTone}
              expanded={m.freightExpanded}
              onToggle={() => m.setFreightExpanded((v) => !v)}
            />
          </>
        )}
      </div>
    </div>
  );
}

// Extracted from ./FactoryFinancialSnapshot.tsx
import { Truck, UserRound, Wallet } from "lucide-react";
import { KpiCard } from "./components/KpiCard";
import { SectionHeader } from "./components/SectionHeader";
import { PinnedAccountsCard } from "./PinnedAccountsCard";
import type { FactoryFinancialSnapshotPageModel } from "./FactoryFinancialSnapshotPageModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog } from "@/i18n/catalog/factory-books";

const cashTone = (balance: number) =>
  balance >= 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground";
const balanceTone = (balance: number) =>
  balance >= 0 ? "text-success-soft-foreground" : "text-warning-soft-foreground";

export function FactoryFinancialSnapshotAccounts({ m }: { m: FactoryFinancialSnapshotPageModel }) {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  // Local alias keeps TypeScript's narrowing of computed.
  const { computed } = m;
  return (
    <div>
      <SectionHeader title={t("factory-books.accountsFinance")} color="var(--factory-color-500)" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {m.isLoading || !computed ? (
          <>
            <KpiCard icon={Wallet} title={t("factory-books.cashBank")} value="—" color="green" loading />
            <KpiCard icon={UserRound} title={t("factory-books.agentAccounts")} value="—" color="amber" loading />
            <KpiCard icon={Truck} title={t("factory-books.freightEmbassyShipping")} value="—" color="amber" loading />
          </>
        ) : (
          <>
            <PinnedAccountsCard
              m={m}
              cardKey="cashbank"
              group={computed.cashBank}
              icon={Wallet}
              title={t("factory-books.cashBank")}
              empty={t("factory-books.clickToAddCash")}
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
              title={t("factory-books.agentAccounts")}
              empty={t("factory-books.clickToAddAgent")}
              hint={computed.agents.net >= 0 ? t("factory-books.netReceivable") : t("factory-books.netPayable")}
              tone={balanceTone}
              expanded={m.agentExpanded}
              onToggle={() => m.setAgentExpanded((v) => !v)}
            />
            <PinnedAccountsCard
              m={m}
              cardKey="freight"
              group={computed.freight}
              icon={Truck}
              title={t("factory-books.freightEmbassyShipping")}
              empty={t("factory-books.clickToAddFreight")}
              hint={computed.freight.net >= 0 ? t("factory-books.netAsset") : t("factory-books.netPayable")}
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

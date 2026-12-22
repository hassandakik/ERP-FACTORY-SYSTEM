// Extracted from ./AgentStatementPanel.tsx to keep that module under the source-size cap.
import { type AgentStatementPanelProps } from "./AgentStatementPanelTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { agentsCatalog } from "@/i18n/catalog/agents";

export function AgentStatementPrintHeader({
  fxWallet,
  companyName,
  selectedAccount,
  periodLabel,
  formatDisplayDate,
}: Pick<AgentStatementPanelProps, "fxWallet" | "companyName" | "selectedAccount" | "formatDisplayDate"> & {
  periodLabel: string;
}) {
  const { t, tNode } = useModuleTranslation(agentsCatalog);

  return (
    <>
      {fxWallet && (
        <div className="hidden print:block text-xs mb-3">
          <strong>{t("agents.fxAgentNativeBalance2")}</strong>{" "}
          {tNode("agents.eurUsdCurrentUsdEquivalentHistorical", {
            eur: fxWallet.state.eur,
            usd: fxWallet.state.usd,
            currentUsd: fxWallet.currentUsd ?? "FX rate missing",
          })}
        </div>
      )}
      {/* Print-only header */}
      <div className="hidden print:block mb-4">
        <div className="text-center">
          <h1 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>{companyName}</h1>
          <h2 style={{ fontSize: 14, fontWeight: 600, margin: "4px 0 0" }}>
            {tNode("agents.agentStatementPanelView.agentLedger", { name: selectedAccount.name })}
          </h2>
        </div>
        <div
          style={{
            borderTop: "1px solid #ccc",
            borderBottom: "1px solid #ccc",
            padding: "6px 0",
            fontSize: 11,
            marginTop: 8,
          }}
        >
          <div>{tNode("agents.period", { periodLabel })}</div>
          <div>
            {t("agents.generated")} {formatDisplayDate(new Date())}
          </div>
        </div>
      </div>
    </>
  );
}

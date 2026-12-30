import { useState } from "react";
import { StickyNote } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { ViewUsd } from "@/components/ViewUsd";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitMockupCatalog } from "@/i18n/catalog/git-mockup";
import { AgentCardReadOnly } from "./AgentCardReadOnly";
import { SendAgentCardButton } from "./SendAgentCardButton";
import { combinedAgentParts } from "./agentCardParts";
import { sendAgentCardToWhatsApp } from "./agentCardWaSend";
import type { AgentCompanyPart, AgentDutySummary } from "./types";

/** One agent across every company the person can open: to read and send, never to change. */
export function AgentCardCombined({ agent, canSend }: { agent: AgentDutySummary; canSend: boolean }) {
  const { toast } = useToast();
  const formatDisplayAmount = useDisplayUsdFormatter();
  const [sending, setSending] = useState(false);
  const send = () =>
    sendAgentCardToWhatsApp({
      agentName: agent.agentName,
      parts: combinedAgentParts(agent),
      transitTransporterFilter: null,
      toast,
      setWaSending: setSending,
      formatDisplayAmount: (value) => formatDisplayAmount(value, 0),
    });
  return (
    <div className="space-y-2">
      {canSend && <SendAgentCardButton agentName={agent.agentName} sending={sending} onSend={send} />}
      <AgentCardReadOnly agent={agent}>
        <CompanyEntries parts={agent.companyParts ?? []} ledgerBalance={agent.ledgerBalance} />
      </AgentCardReadOnly>
    </div>
  );
}

function CompanyEntries({ parts, ledgerBalance }: { parts: AgentCompanyPart[]; ledgerBalance: number | null }) {
  const { t } = useModuleTranslation(gitMockupCatalog);
  const notes = parts.filter((part) => part.agent.note);
  const entries = parts.flatMap(({ agent, companyName }) =>
    (agent.adjustments ?? []).map((entry) => ({ ...entry, companyName }))
  );
  const net = entries.reduce((sum, entry) => sum + (entry.type === "debit" ? entry.amount : -entry.amount), 0);
  return (
    <>
      {notes.map(({ agent, companyName }) => (
        <div
          key={companyName}
          className="flex items-start gap-2 border-b bg-warning-soft px-3 py-2 text-xs text-warning-soft-foreground"
        >
          <StickyNote className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <p className="whitespace-pre-wrap leading-relaxed">
            <strong>{companyName}</strong> {agent.note}
          </p>
        </div>
      ))}
      {entries.length > 0 && (
        <div className="space-y-1 border-b px-3 py-2 text-xs">
          {entries.map((entry) => (
            <div key={entry.id} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate">
                {entry.description} <span className="text-muted-foreground">{entry.companyName}</span>
              </span>
              <span className="font-semibold tabular-nums">
                <ViewUsd value={entry.amount} />
              </span>
              <span className="text-muted-foreground">
                {entry.type === "debit" ? t("git-mockup.dr") : t("git-mockup.cr")}
              </span>
            </div>
          ))}
          {ledgerBalance !== null && (
            <div className="flex items-center justify-between border-t pt-1 font-semibold">
              <span>{t("git-mockup.balanceAfterEntries")}</span>
              <ViewUsd value={ledgerBalance - net} />
            </div>
          )}
        </div>
      )}
    </>
  );
}

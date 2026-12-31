import type { AgentCompanyPart, AgentDutyCompanySection, AgentDutySummary } from "./types";

const CONF_RANK: Record<AgentDutySummary["matchConfidence"], number> = { exact: 0, fuzzy: 1, unmapped: 2 };

function groupAgentsByName(sections: AgentDutyCompanySection[]) {
  const agentMap = new Map<string, AgentCompanyPart[]>();
  for (const section of sections) {
    for (const agent of section.agents) {
      const key = agent.agentName.trim().toLowerCase();
      let group = agentMap.get(key);
      if (!group) {
        group = [];
        agentMap.set(key, group);
      }
      group.push({ companyName: section.companyName, agent });
    }
  }
  return agentMap;
}

function mergeAgentGroup(group: AgentDutySummary[]): AgentDutySummary {
  const hasNullBalance = group.some((a) => a.ledgerBalance === null);
  const hasNullOpen = group.some((a) => a.openBalance === null);
  const accountNames = [...new Set(group.map((a) => a.ledgerAccountName).filter(Boolean))];
  const worstConf = group.reduce<AgentDutySummary["matchConfidence"]>(
    (best, a) => (CONF_RANK[a.matchConfidence] > CONF_RANK[best] ? a.matchConfidence : best),
    "exact"
  );
  return {
    agentName: group[0].agentName,
    ledgerAccountId: null,
    ledgerAccountName: accountNames.length > 0 ? accountNames.join(" / ") : null,
    matchConfidence: worstConf,
    ledgerBalance: hasNullBalance ? null : group.reduce((s, a) => s + (a.ledgerBalance ?? 0), 0),
    containerDutyTotal: group.reduce((s, a) => s + a.containerDutyTotal, 0),
    offloadedDutyTotal: group.reduce((s, a) => s + a.offloadedDutyTotal, 0),
    clearedByPayments: group.reduce((s, a) => s + a.clearedByPayments, 0),
    openBalance: hasNullOpen ? null : group.reduce((s, a) => s + (a.openBalance ?? 0), 0),
    warnings: [...new Set(group.flatMap((a) => a.warnings))],
    clearedRows: group.flatMap((a) => a.clearedRows),
    partialRows: group.flatMap((a) => a.partialRows),
    openRows: group.flatMap((a) => a.openRows),
    activePreviewRows: group.flatMap((a) => a.activePreviewRows),
  };
}

/** Merges agents with the same name across companies into one "All Companies" section. */
export function mergeAgentsAcrossCompanies(sections: AgentDutyCompanySection[]): AgentDutyCompanySection[] {
  const merged: AgentDutySummary[] = [];
  for (const [, group] of groupAgentsByName(sections)) {
    const agents = group.map((part) => part.agent);
    merged.push({ ...(agents.length === 1 ? agents[0] : mergeAgentGroup(agents)), companyParts: group });
  }
  merged.sort((a, b) => a.agentName.localeCompare(b.agentName));
  return [{ companyId: 0, companyName: "All Companies", agents: merged }];
}

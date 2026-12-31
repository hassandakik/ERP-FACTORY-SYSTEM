import type { AgentDutySummary } from "./types";
import type { AdjEntry } from "./AgentCardTypes";

/** One company's card for an agent, with everything the WhatsApp picture needs. */
export interface AgentCardPart {
  agent: AgentDutySummary;
  customOrder: number[] | null;
  adjustments: AdjEntry[];
  prepaidIds: number[];
}

export const agentOrderStorageKey = (agentName: string) => `agent-order-${agentName}`;

/** The priority order this browser saved for the agent's containers. */
export function savedAgentOrder(agentName: string): number[] | null {
  try {
    const saved = localStorage.getItem(agentOrderStorageKey(agentName));
    return saved ? JSON.parse(saved) : null;
  } catch {
    return null;
  }
}

/** The company cards behind a combined card. */
export function combinedAgentParts(agent: AgentDutySummary): AgentCardPart[] {
  return (agent.companyParts ?? []).map((part) => ({
    agent: part.agent,
    customOrder: savedAgentOrder(part.agent.agentName),
    adjustments: part.agent.adjustments ?? [],
    prepaidIds: part.agent.prepaidContainerIds ?? [],
  }));
}

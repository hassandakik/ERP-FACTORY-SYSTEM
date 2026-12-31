import { sql } from "drizzle-orm";
import { db } from "../../db";
import { toMoney } from "../../lib/money";
import { resultRows } from "../../lib/queryResult";
import { sqlArray } from "../../lib/sqlArray";

type AgentRow = { company_id: number; agent_name: string };

export interface AgentCardEntries {
  note: string;
  adjustments: Array<{ id: number; description: string; amount: number; type: string }>;
  prepaidContainerIds: number[];
}

/**
 * What people added to the agent cards of these companies: notes, manual entries and prepaid containers.
 * Read-only. The caller must already have checked that the user may open every company passed in.
 */
export async function loadAgentCardEntries(companyIds: number[]) {
  const cards = new Map<string, AgentCardEntries>();
  const keyOf = (companyId: number, agentName: string) => JSON.stringify([Number(companyId), agentName]);
  const cardOf = (companyId: number, agentName: string): AgentCardEntries => {
    const key = keyOf(companyId, agentName);
    const card = cards.get(key) ?? { note: "", adjustments: [], prepaidContainerIds: [] };
    cards.set(key, card);
    return card;
  };
  if (companyIds.length > 0) {
    const ids = sqlArray(companyIds);
    const [notes, entries, prepaid] = await Promise.all([
      db.execute(sql`SELECT company_id, agent_name, note FROM git_agent_notes WHERE company_id = ANY(${ids})`),
      db.execute(
        sql`SELECT company_id, agent_name, id, description, amount, type FROM git_agent_adjustments
            WHERE company_id = ANY(${ids}) ORDER BY created_at ASC, id ASC`
      ),
      db.execute(
        sql`SELECT company_id, agent_name, container_id FROM git_prepaid_designations
            WHERE company_id = ANY(${ids}) ORDER BY created_at ASC`
      ),
    ]);
    for (const row of resultRows<AgentRow & { note: string | null }>(notes)) {
      cardOf(row.company_id, row.agent_name).note = row.note ?? "";
    }
    for (const row of resultRows<AgentRow & { id: number; description: string | null; amount: string; type: string }>(
      entries
    )) {
      cardOf(row.company_id, row.agent_name).adjustments.push({
        id: row.id,
        description: row.description ?? "",
        amount: toMoney(row.amount).toNumber(),
        type: row.type,
      });
    }
    for (const row of resultRows<AgentRow & { container_id: number }>(prepaid)) {
      cardOf(row.company_id, row.agent_name).prepaidContainerIds.push(Number(row.container_id));
    }
  }
  return (companyId: number, agentName: string): AgentCardEntries =>
    cards.get(keyOf(companyId, agentName)) ?? { note: "", adjustments: [], prepaidContainerIds: [] };
}

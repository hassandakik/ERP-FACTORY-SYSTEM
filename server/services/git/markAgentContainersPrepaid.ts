import { db } from "../../db";
import { sql } from "drizzle-orm";

interface MarkAgentContainersPrepaidInput {
  companyId: number;
  agentName: string;
  containerIds: number[];
  userId: unknown;
}

export async function markAgentContainersPrepaid({
  companyId,
  agentName,
  containerIds,
  userId,
}: MarkAgentContainersPrepaidInput) {
  await db.execute(
    sql`DELETE FROM git_prepaid_designations WHERE company_id = ${companyId} AND agent_name = ${agentName}`
  );
  for (const cid of containerIds) {
    await db.execute(
      sql`INSERT INTO git_prepaid_designations (company_id, agent_name, container_id, designated_by)
              VALUES (${companyId}, ${agentName}, ${cid}, ${userId})
              ON CONFLICT (company_id, agent_name, container_id) DO NOTHING`
    );
  }
  return { ok: true, count: containerIds.length };
}

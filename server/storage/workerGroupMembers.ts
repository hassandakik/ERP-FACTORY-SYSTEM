import { and, eq, inArray } from "drizzle-orm";
import { db } from "../db";
import { groupBy } from "../lib/groupBy";
import * as schema from "@shared/schema";

/** The Worker employees in each given group of the company, in employee order. */
export async function getWorkersByGroup(
  groupIds: number[],
  companyId: number
): Promise<Map<number, schema.Employee[]>> {
  if (groupIds.length === 0) return new Map();
  const rows = await db
    .select({ groupId: schema.employeeGroupMembers.employeeGroupId, worker: schema.employees })
    .from(schema.employeeGroupMembers)
    .innerJoin(schema.employees, eq(schema.employeeGroupMembers.employeeId, schema.employees.id))
    .where(
      and(
        inArray(schema.employeeGroupMembers.employeeGroupId, groupIds),
        eq(schema.employees.companyId, companyId),
        eq(schema.employees.employeeType, "Worker")
      )
    )
    .orderBy(schema.employees.id);
  const members = [...groupBy(rows, (row) => row.groupId)];
  return new Map(members.map(([groupId, group]) => [groupId, group.map((member) => member.worker)]));
}

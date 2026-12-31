import { and, inArray, sql } from "drizzle-orm";
import { hmdConnectorSecurityRecords as records } from "@shared/schema";
import { db } from "../../../db";

const DAY = 24 * 60 * 60 * 1000;

/**
 * Deletes sign-in records that ended more than a day ago. Named people
 * (`enrollment`) and the audit log have no end and are never touched.
 */
export async function cleanConnectorRecords(now = Date.now()): Promise<number> {
  const result = await db
    .delete(records)
    .where(
      and(
        inArray(records.namespace, ["browser_proof", "code", "access", "refresh", "family"]),
        sql`(${records.payload} ->> 'expiresAt')::bigint < ${now - DAY}`
      )
    );
  return result.rowCount ?? 0;
}

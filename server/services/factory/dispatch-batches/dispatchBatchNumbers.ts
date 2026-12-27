import type { DbTransaction } from "../../../db";
import { z } from "zod";
import { emptyQuery, type RequestSchemas } from "../../../lib/validateRequest";
import { sql } from "drizzle-orm";
import { firstRow } from "../../../lib/queryResult";

const optionalText = z.string().nullable().optional();
const numberOrString = z.union([z.number(), z.string()]);

export const createBatchInput = {
  query: emptyQuery,
  body: z.strictObject({
    customerId: numberOrString.optional(),
    proformaId: numberOrString.nullable().optional(),
    batchDate: z.string().optional(),
    destination: optionalText,
    notes: optionalText,
    currency: optionalText,
    priceMode: optionalText,
  }),
} satisfies RequestSchemas;

export async function allocateDispatchBatchNumber(tx: DbTransaction, companyId: number): Promise<string> {
  // Generate batch number
  let seqRows = await tx.execute(
    sql`SELECT next_number FROM customer_dispatch_batch_sequences WHERE company_id = ${companyId} FOR UPDATE`
  );
  let seqRow = firstRow<{ next_number?: number; nextNumber?: number }>(seqRows);
  if (!seqRow) {
    await tx.execute(
      sql`INSERT INTO customer_dispatch_batch_sequences (company_id, next_number) VALUES (${companyId}, 1) ON CONFLICT (company_id) DO NOTHING`
    );
    seqRows = await tx.execute(
      sql`SELECT next_number FROM customer_dispatch_batch_sequences WHERE company_id = ${companyId} FOR UPDATE`
    );
    seqRow = firstRow<{ next_number?: number; nextNumber?: number }>(seqRows);
  }
  const nextNum = Number(seqRow?.next_number ?? seqRow?.nextNumber ?? 1);
  await tx.execute(
    sql`UPDATE customer_dispatch_batch_sequences SET next_number = ${nextNum + 1} WHERE company_id = ${companyId}`
  );
  return `DB-${String(nextNum).padStart(6, "0")}`;
}

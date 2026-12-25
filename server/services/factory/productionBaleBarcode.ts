import { baleSequences } from "@shared/schema";
import { eq } from "drizzle-orm";
import type { DbTransaction } from "../../db";

/** The company's next HD barcode; the sequence row stays locked until the transaction ends. */
export async function nextProductionBarcodeTx(tx: DbTransaction, companyId: number) {
  // Generate unique barcode within transaction
  const [sequence] = await tx.select().from(baleSequences).where(eq(baleSequences.companyId, companyId)).for("update"); // Lock the row

  let barcode: string;
  if (!sequence) {
    // Create new sequence
    const [newSeq] = await tx.insert(baleSequences).values({ companyId, nextNumber: 2 }).returning();
    barcode = `HD${String(newSeq.nextNumber - 1).padStart(5, "0")}`;
  } else {
    // Increment and use
    barcode = `HD${String(sequence.nextNumber).padStart(5, "0")}`;
    await tx
      .update(baleSequences)
      .set({ nextNumber: sequence.nextNumber + 1 })
      .where(eq(baleSequences.id, sequence.id));
  }
  return barcode;
}

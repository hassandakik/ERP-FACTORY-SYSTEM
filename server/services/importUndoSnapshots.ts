/**
 * "Undo last import" of the container tracking sheets. The replaced values are
 * stored in the transaction that replaces them, so an import is applied in full
 * and can be undone, or changes nothing, whichever server handles the undo.
 */
import { and, eq, gt, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { importUndoSnapshots, type ImportUndoChange, type ImportUndoKind } from "@shared/schema";
import type { DbTransaction } from "../db";

const UNDO_LIFETIME = sql`interval '2 hours'`;

/**
 * Tracking imports and undos of one kind run one after the other. Each holds
 * the row locks of every container it touches, and two sheets listing the same
 * containers in a different order would otherwise deadlock.
 */
export async function lockTrackingImportsTx(tx: DbTransaction, kind: ImportUndoKind): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('tracking-import'), hashtext(${kind}))`);
}

/** Stores what an import replaced and returns the id that undoes it; null when it changed nothing. */
export async function saveImportUndoTx(
  tx: DbTransaction,
  companyId: number,
  kind: ImportUndoKind,
  changes: ImportUndoChange[]
): Promise<string | null> {
  await tx.delete(importUndoSnapshots).where(lte(importUndoSnapshots.createdAt, sql`now() - ${UNDO_LIFETIME}`));
  if (changes.length === 0) return null;
  const [saved] = await tx
    .insert(importUndoSnapshots)
    .values({ companyId, kind, changes })
    .returning({ id: importUndoSnapshots.id });
  return saved.id;
}

/** The unexpired snapshot, locked so it can be used only once; undefined when it is unknown or already used. */
export async function lockImportUndoTx(tx: DbTransaction, importId: string, kind: ImportUndoKind) {
  if (!z.uuid().safeParse(importId).success) return undefined;
  const [snapshot] = await tx
    .select()
    .from(importUndoSnapshots)
    .where(
      and(
        eq(importUndoSnapshots.id, importId),
        eq(importUndoSnapshots.kind, kind),
        gt(importUndoSnapshots.createdAt, sql`now() - ${UNDO_LIFETIME}`)
      )
    )
    .for("update");
  return snapshot;
}

export async function deleteImportUndoTx(tx: DbTransaction, importId: string): Promise<void> {
  await tx.delete(importUndoSnapshots).where(eq(importUndoSnapshots.id, importId));
}

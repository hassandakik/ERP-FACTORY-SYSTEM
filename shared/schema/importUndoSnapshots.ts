import { sql } from "drizzle-orm";
import { check, index, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { companies } from "./common";

/** One row an import changed, with the values it replaced. */
export type ImportUndoChange = { id: number; containerNumber: string; prevData: Record<string, unknown> };
export type ImportUndoKind = "git-containers" | "sp-tracking";

/** What the last tracking imports replaced, so each can be undone once within 2 hours (migration 0121). */
export const importUndoSnapshots = pgTable(
  "import_undo_snapshots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    kind: text("kind").$type<ImportUndoKind>().notNull(),
    changes: jsonb("changes").$type<ImportUndoChange[]>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("import_undo_snapshots_company_id_idx").on(t.companyId),
    index("import_undo_snapshots_created_at_idx").on(t.createdAt),
    check("import_undo_snapshots_kind_check", sql`${t.kind} IN ('git-containers', 'sp-tracking')`),
  ]
);

// Stock grades and stock categories: the list, create, rename/activate and deactivate behind
// /api/stock-grades and /api/stock-categories. Moved from server/routes/stock/groups-items/grades.ts
// and categories.ts, which held the same handlers for the two tables (identical columns).
import { and, asc, eq } from "drizzle-orm";
import { insertStockCategorySchema, insertStockGradeSchema, stockCategories, stockGrades } from "@shared/schema";
import { apiError, formatServerMessage } from "@shared/i18n/serverMessages";
import { db } from "../../db";
import { writeAuditEvent } from "../audit";
import { StockItemServiceError, type StockItemActor } from "./stockItemServiceError";

interface StockTaxonomy<TTable extends typeof stockGrades | typeof stockCategories> {
  table: TTable;
  tableName: "stock_grades" | "stock_categories";
  /** Message codes for the not-found refusal and the deactivated reply. */
  notFoundCode: "STOCK_GRADE_NOT_FOUND" | "STOCK_CATEGORY_NOT_FOUND";
  deactivatedCode: "STOCK_GRADE_DEACTIVATED" | "STOCK_CATEGORY_DEACTIVATED";
  insertSchema: typeof insertStockGradeSchema | typeof insertStockCategorySchema;
}

export const STOCK_GRADES: StockTaxonomy<typeof stockGrades> = {
  table: stockGrades,
  tableName: "stock_grades",
  notFoundCode: "STOCK_GRADE_NOT_FOUND",
  deactivatedCode: "STOCK_GRADE_DEACTIVATED",
  insertSchema: insertStockGradeSchema,
};

export const STOCK_CATEGORIES: StockTaxonomy<typeof stockCategories> = {
  table: stockCategories,
  tableName: "stock_categories",
  notFoundCode: "STOCK_CATEGORY_NOT_FOUND",
  deactivatedCode: "STOCK_CATEGORY_DEACTIVATED",
  insertSchema: insertStockCategorySchema,
};

type AnyStockTaxonomy = typeof STOCK_GRADES | typeof STOCK_CATEGORIES;

function requireCompany(companyId: number | undefined): number {
  if (!companyId) throw new StockItemServiceError(400, "No company selected");
  return companyId;
}

/** The company's entries by name; inactive ones only when asked. */
export async function listStockTaxonomy(
  kind: AnyStockTaxonomy,
  input: { companyId: number | undefined; includeInactive: boolean }
) {
  const companyId = requireCompany(input.companyId);
  const table = kind.table as typeof stockGrades;
  const conds = [eq(table.companyId, companyId)];
  if (!input.includeInactive) conds.push(eq(table.active, true));
  return db
    .select()
    .from(table)
    .where(and(...conds))
    .orderBy(asc(table.name));
}

/** Creates an entry in the company; the write and its audit commit together (Phase 21 B). */
export async function createStockTaxonomyEntry(
  kind: AnyStockTaxonomy,
  input: { companyId: number | undefined; body: Record<string, unknown>; actor: StockItemActor }
) {
  const companyId = requireCompany(input.companyId);
  const parsed = kind.insertSchema.parse({ ...input.body, companyId });
  const table = kind.table as typeof stockGrades;
  return db.transaction(async (tx) => {
    const [written] = await tx.insert(table).values(parsed).returning();
    await writeAuditEvent(
      {
        userId: input.actor.userId,
        username: input.actor.username,
        companyId,
        action: "create",
        tableName: kind.tableName,
        recordId: written.id,
        recordIdentifier: written.name,
        changes: { name: { old: null, new: written.name } },
      },
      tx
    );
    return written;
  });
}

async function loadCompanyEntry(kind: AnyStockTaxonomy, companyId: number | undefined, idParam: string) {
  const scopedCompanyId = requireCompany(companyId);
  const id = parseInt(idParam);
  if (isNaN(id)) throw new StockItemServiceError(400, "Invalid ID");
  const table = kind.table as typeof stockGrades;
  const [existing] = await db
    .select()
    .from(table)
    .where(and(eq(table.id, id), eq(table.companyId, scopedCompanyId)));
  if (!existing) throw new StockItemServiceError(404, formatServerMessage(kind.notFoundCode, "en"));
  return { companyId: scopedCompanyId, id, existing, table };
}

/** Renames and/or (de)activates an entry; the write and its audit commit together. */
export async function updateStockTaxonomyEntry(
  kind: AnyStockTaxonomy,
  input: {
    companyId: number | undefined;
    idParam: string;
    body: { name?: unknown; active?: boolean };
    actor: StockItemActor;
  }
) {
  const { companyId, id, existing, table } = await loadCompanyEntry(kind, input.companyId, input.idParam);
  const updates: Partial<typeof stockGrades.$inferInsert> = {};
  if (input.body.name !== undefined) {
    const n = String(input.body.name).trim();
    if (!n) throw new StockItemServiceError(400, "Name is required");
    updates.name = n;
  }
  if (input.body.active !== undefined) updates.active = input.body.active;
  return db.transaction(async (tx) => {
    const [written] = await tx.update(table).set(updates).where(eq(table.id, id)).returning();
    await writeAuditEvent(
      {
        userId: input.actor.userId,
        username: input.actor.username,
        companyId,
        action: "update",
        tableName: kind.tableName,
        recordId: id,
        recordIdentifier: written.name,
        changes: Object.fromEntries(
          Object.entries(updates).map(([k, v]) => [k, { old: (existing as { [key: string]: unknown })[k], new: v }])
        ),
      },
      tx
    );
    return written;
  });
}

/** Deactivates an entry (it stays on the items that use it); returns the route's message. */
export async function deactivateStockTaxonomyEntry(
  kind: AnyStockTaxonomy,
  input: { companyId: number | undefined; idParam: string; actor: StockItemActor }
) {
  const { companyId, id, existing, table } = await loadCompanyEntry(kind, input.companyId, input.idParam);
  await db.transaction(async (tx) => {
    await tx.update(table).set({ active: false }).where(eq(table.id, id));
    await writeAuditEvent(
      {
        userId: input.actor.userId,
        username: input.actor.username,
        companyId,
        action: "update",
        tableName: kind.tableName,
        recordId: id,
        recordIdentifier: existing.name,
        changes: { active: { old: true, new: false } },
      },
      tx
    );
  });
  return apiError(kind.deactivatedCode);
}

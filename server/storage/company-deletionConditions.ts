// Extracted from ./company-deletion.ts
import {
  MAX_DERIVED_CONDITIONS,
  DEPENDENT_DELETE_ACTIONS,
  RETAINED_TABLES,
  addCondition,
  foreignKeyMatchCondition,
  isSemanticCompanyReference,
  quoteIdent,
  type ForeignKey,
  type NullableReference,
  type PendingCondition,
} from "./company-deletion-schema-metadata";

export function buildDeletionConditions(
  columnsByTable: Map<string, Map<string, { notNull: boolean }>>,
  foreignKeys: ForeignKey[]
): {
  conditions: Map<string, Map<string, string[]>>;
  nullableReferences: NullableReference[];
} {
  const conditions = new Map<string, Map<string, string[]>>();
  const nullableReferences = new Map<string, NullableReference>();
  const queue: PendingCondition[] = [];
  let derivedCount = 0;

  const rememberNullableReference = (table: string, column: string) => {
    nullableReferences.set(`${table}.${column}`, { table, column });
  };

  for (const [table, columns] of columnsByTable) {
    if (RETAINED_TABLES.has(table)) continue;
    if (table !== "companies" && columns.has("company_id")) {
      addCondition(conditions, queue, table, `${quoteIdent("company_id")} = $1`, [table]);
    }

    for (const [column, metadata] of columns) {
      if (!isSemanticCompanyReference(column)) continue;
      if (metadata.notNull) {
        if (table !== "companies") {
          addCondition(conditions, queue, table, `${quoteIdent(column)} = $1`, [table]);
        }
      } else {
        rememberNullableReference(table, column);
      }
    }
  }

  // Also honor direct company foreign keys whose column happens not to use the
  // conventional *_company_id naming pattern.
  collectForeignKeys(foreignKeys, columnsByTable, conditions, queue, rememberNullableReference);

  const childrenByParent = groupDependentChildren(foreignKeys);

  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const item = queue[cursor];
    for (const foreignKey of childrenByParent.get(item.table) ?? []) {
      if (foreignKey.childTable === foreignKey.parentTable) continue;

      // A table with its own company_id is tenant-owned. Never widen its delete
      // predicate through an FK to another company's row. Nullable cross-company
      // references are detached later; non-null references fail closed.
      if (columnsByTable.get(foreignKey.childTable)?.has("company_id")) continue;
      if (item.path.includes(foreignKey.childTable)) continue;

      const condition = foreignKeyMatchCondition(foreignKey, item.condition);
      if (addCondition(conditions, queue, foreignKey.childTable, condition, [...item.path, foreignKey.childTable])) {
        derivedCount += 1;
        if (derivedCount > MAX_DERIVED_CONDITIONS) {
          throw new Error("Company deletion dependency graph is too complex to resolve safely.");
        }
      }
    }
  }

  return { conditions, nullableReferences: [...nullableReferences.values()] };
}

function groupDependentChildren(foreignKeys: ForeignKey[]): Map<string, ForeignKey[]> {
  const childrenByParent = new Map<string, ForeignKey[]>();
  for (const foreignKey of foreignKeys) {
    if (!DEPENDENT_DELETE_ACTIONS.has(foreignKey.deleteAction)) continue;
    if (RETAINED_TABLES.has(foreignKey.childTable)) continue;
    const children = childrenByParent.get(foreignKey.parentTable) ?? [];
    children.push(foreignKey);
    childrenByParent.set(foreignKey.parentTable, children);
  }

  return childrenByParent;
}

function collectForeignKeys(
  foreignKeys: ForeignKey[],
  columnsByTable: Map<string, Map<string, { notNull: boolean }>>,
  conditions: Map<string, Map<string, string[]>>,
  queue: PendingCondition[],
  rememberNullableReference: (table: string, column: string) => void
) {
  for (const foreignKey of foreignKeys) {
    if (
      foreignKey.parentTable !== "companies" ||
      foreignKey.parentColumns.length !== 1 ||
      foreignKey.parentColumns[0] !== "id" ||
      foreignKey.childColumns.length !== 1
    ) {
      continue;
    }

    const childColumn = foreignKey.childColumns[0];
    if (childColumn === "company_id") continue;
    const metadata = columnsByTable.get(foreignKey.childTable)?.get(childColumn);
    if (!metadata) continue;

    if (metadata.notNull) {
      addCondition(conditions, queue, foreignKey.childTable, `${quoteIdent(childColumn)} = $1`, [
        foreignKey.childTable,
      ]);
    } else {
      rememberNullableReference(foreignKey.childTable, childColumn);
    }
  }
}

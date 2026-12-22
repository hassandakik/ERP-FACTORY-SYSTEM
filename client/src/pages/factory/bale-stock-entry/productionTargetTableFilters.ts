import type { HeaderKind } from "@shared/columnHeaderConditions";
import type { ColumnValues } from "@shared/loadedColumnHeaders";
import type { FactoryStaffTrackingTranslationKey } from "@/i18n/factoryStaffTrackingTranslations";
import {
  statusTranslationKey,
  type PeriodType,
  type ProductionGroup,
  type ProductionRow,
} from "../factoryProductionTargetsModel";

const periodFields = ["person", "category", "target", "produced", "difference", "status"] as const;
const dailyFields = ["person", "notes", "category", "target", "produced", "difference", "status"] as const;
export type ProductionTargetField = (typeof dailyFields)[number];
export const productionTargetFields = (period: PeriodType) => (period === "daily" ? dailyFields : periodFields);
type Translate = (key: FactoryStaffTrackingTranslationKey) => string;

export function productionMembers(row: ProductionRow) {
  return (
    row.displayMembers ?? [
      { personId: row.personId, name: row.name, code: row.code, status: row.status, active: row.active },
    ]
  );
}

export function productionComparisonTarget(row: ProductionRow, period: PeriodType) {
  return period === "daily"
    ? row.targetBales
    : (row.missingTargetDays ?? 0) > 0 || row.targetBales == null
      ? null
      : row.targetBales - (row.absentTargetBales ?? 0);
}

export function productionNotes(row: ProductionRow, notes: ReadonlyMap<number, string>) {
  return [
    ...new Set(
      productionMembers(row)
        .map((member) => notes.get(member.personId) ?? "")
        .filter(Boolean)
    ),
  ].join("\n");
}

export function productionStatus(
  row: ProductionRow,
  status: ProductionRow["status"],
  period: PeriodType,
  tr: Translate
) {
  return period === "daily"
    ? tr(statusTranslationKey(status))
    : (row.absentDays ?? 0) > 0
      ? `${tr("absent")} ${row.absentDays}/${row.periodDays ?? 0}`
      : tr("present");
}

type FilterRow = {
  group: string;
  row: ProductionRow;
  cells: Record<ProductionTargetField, string | null>;
};

export const productionTargetKinds: Record<ProductionTargetField, HeaderKind> = {
  person: "text",
  notes: "text",
  category: "text",
  target: "number",
  produced: "number",
  difference: "number",
  status: "text",
};
export const productionTargetValues: ColumnValues<FilterRow, ProductionTargetField> = {
  person: (r) => r.cells.person,
  notes: (r) => r.cells.notes,
  category: (r) => r.cells.category,
  target: (r) => r.cells.target,
  produced: (r) => r.cells.produced,
  difference: (r) => r.cells.difference,
  status: (r) => r.cells.status,
};

export function buildProductionTargetFilterRows(
  groups: readonly ProductionGroup[],
  notes: ReadonlyMap<number, string>,
  period: PeriodType,
  tr: Translate
): FilterRow[] {
  return groups.flatMap((group) =>
    group.rows.map((row) => {
      const members = productionMembers(row);
      const comparison = productionComparisonTarget(row, period);
      return {
        group: group.label,
        row,
        cells: {
          person: members.map((member) => member.name).join(" / ") || null,
          notes: period === "daily" ? productionNotes(row, notes) || null : null,
          category: row.category || null,
          target: row.targetBales == null ? null : String(row.targetBales),
          produced: String(row.producedBales ?? 0),
          difference: comparison == null || row.producedBales == null ? null : String(row.producedBales - comparison),
          status:
            [...new Set(members.map((member) => productionStatus(row, member.status, period, tr)))].join(" / ") || null,
        },
      };
    })
  );
}

/** Preserve linked rows and category sections; other sorts order rows within each section. */
export function regroupProductionTargetRows(
  filtered: readonly FilterRow[],
  original: readonly ProductionGroup[],
  sortField?: ProductionTargetField
): ProductionGroup[] {
  const groups = new Map<string, ProductionGroup>();
  if (sortField !== "category") original.forEach((group) => groups.set(group.label, { label: group.label, rows: [] }));
  for (const item of filtered) {
    const group = groups.get(item.group) ?? { label: item.group, rows: [] };
    group.rows.push(item.row);
    groups.set(item.group, group);
  }
  return [...groups.values()].filter((group) => group.rows.length > 0);
}

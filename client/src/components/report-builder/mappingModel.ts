import {
  accountSelectionSchema,
  sortAccountIdentities,
  accountIdentityKey,
  type ReportAccountIdentity,
  type ReportSourceDescriptor,
  type ReportSourceColumn,
} from "@shared/reportBuilder/dataSources";
import {
  templateDefinitionSchema,
  blankTemplateDefinition,
  type TemplateBinding,
  type TemplateTable,
  type TemplateDefinition,
} from "@shared/reportBuilder/templateDefinition";
import { tableFieldIssues, filterMatchesType } from "@shared/reportBuilder/layoutFieldValidation";
import { operationalColumns } from "@shared/reportBuilder/operationalConfig";
import { STATEMENT_DERIVED_COLUMNS } from "@shared/reportBuilder/statementConfig";
import type { AccountPickerCompany, AccountPickerRow } from "@shared/reportBuilder/accountGroups";
import { parseOrExplain } from "./editorModel";
import { reportBuilderText } from "@/i18n/catalog/report-builder";

export interface MappingCatalog {
  companies: readonly AccountPickerCompany[];
  sources: readonly ReportSourceDescriptor[];
}
export interface AccountSearchInput {
  companyId: number;
  accountKind: ReportAccountIdentity["accountKind"];
  query: string;
  includeInactive: boolean;
  cursor: string | null;
}
export interface MappingAdapter {
  searchAccounts(input: AccountSearchInput): Promise<{ items: readonly AccountPickerRow[]; next: string | null }>;
  listGroups?(cursor: string | null): Promise<{ items: readonly { id: string; name: string }[]; next: string | null }>;
  readGroup?(id: string): Promise<{ members: readonly ReportAccountIdentity[]; archived: boolean }>;
  createGroup?(input: { name: string; members: ReportAccountIdentity[] }): Promise<{ id: string }>;
}
export function checkedMembers(
  items: readonly ReportAccountIdentity[],
  catalog: MappingCatalog
): ReportAccountIdentity[] {
  const members = parseOrExplain(accountSelectionSchema, sortAccountIdentities(items));
  const allowed = new Set(catalog.companies.map((c) => c.companyId));
  if (members.some((m) => !allowed.has(m.companyId)))
    throw Error(reportBuilderText("report-builder.selectionIncludesUnavailableCo"));
  return members;
}
export function toggleMember(
  items: readonly ReportAccountIdentity[],
  item: ReportAccountIdentity,
  catalog: MappingCatalog
): ReportAccountIdentity[] {
  const key = accountIdentityKey(item);
  const remaining = items.filter((m) => accountIdentityKey(m) !== key);
  return remaining.length !== items.length
    ? remaining.length
      ? checkedMembers(remaining, catalog)
      : []
    : checkedMembers([...items, item], catalog);
}
export function checkedBinding(input: unknown, catalog: MappingCatalog): TemplateBinding {
  const binding = parseOrExplain(templateDefinitionSchema, { ...blankTemplateDefinition(), bindings: [input] })
    .bindings[0];
  if (
    !catalog.sources.some((s) => s.id === binding.source) ||
    binding.companyIds.some((id) => !catalog.companies.some((c) => c.companyId === id))
  )
    throw Error(reportBuilderText("report-builder.sourceOrCompanyUnavailable"));
  return binding;
}
export interface AccountBindingSelection {
  key: string;
  source: "account-balances" | "account-statement" | "account-fx-closing";
  members: readonly ReportAccountIdentity[];
  period: TemplateBinding["period"];
  fxClosing?: TemplateBinding["fxClosing"];
}
export function makeAccountBinding(selection: AccountBindingSelection, catalog: MappingCatalog): TemplateBinding {
  const { key, source, members, period, fxClosing } = selection;
  const selected = checkedMembers(members, catalog);
  const companyIds = [...new Set(selected.map((m) => m.companyId))];
  if (source === "account-statement") {
    if (selected.length !== 1) throw Error(reportBuilderText("report-builder.selectExactlyOneStatement"));
    return checkedBinding(
      { key, source, companyIds, period, accountKind: selected[0].accountKind, recordIds: [selected[0].accountId] },
      catalog
    );
  }
  return checkedBinding(
    {
      key,
      source,
      companyIds,
      period,
      accountSelections: selected,
      maxRows: selected.length,
      ...(source === "account-fx-closing" ? { fxClosing } : {}),
    },
    catalog
  );
}
export function mappedColumns(
  table: TemplateTable,
  definition: TemplateDefinition,
  catalog: MappingCatalog
): readonly ReportSourceColumn[] {
  const binding = definition.bindings.find((b) => b.key === table.bindingKey);
  const base = catalog.sources.find((s) => s.id === binding?.source);
  if (!base) return [];
  return [
    ...base.columns,
    ...(table.operational ? operationalColumns(table.operational) : table.statement ? STATEMENT_DERIVED_COLUMNS : []),
  ];
}
export function checkedTable(table: TemplateTable, columns: readonly ReportSourceColumn[]): TemplateTable {
  if (!columns.length || tableFieldIssues(table, columns).length)
    throw Error(reportBuilderText("report-builder.invalidFieldFilterOr"));
  if (!table.columns.length || new Set(table.columns.map((c) => c.field)).size !== table.columns.length)
    throw Error(reportBuilderText("report-builder.selectUniqueColumns"));
  return table;
}
type FilterValue = string | number | boolean | null;
function typedFilterValue(column: ReportSourceColumn, text: string): FilterValue {
  if (column.type === "integer") {
    if (!/^-?\d+$/.test(text)) throw Error(reportBuilderText("report-builder.enterAnInteger"));
    return Number(text);
  }
  if (column.type === "boolean") {
    if (text !== "true" && text !== "false") throw Error(reportBuilderText("report-builder.enterTrueOrFalse"));
    return text === "true";
  }
  return text;
}
function assertCalendarDate(column: ReportSourceColumn, value: FilterValue): void {
  if (column.type !== "date" || typeof value !== "string") return;
  const d = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== value)
    throw Error(reportBuilderText("report-builder.invalidCalendarDate"));
}
export function parseFilterValue(column: ReportSourceColumn, text: string, isNull: boolean): FilterValue {
  const value = isNull ? null : typedFilterValue(column, text);
  if (!filterMatchesType(column, value)) throw Error(reportBuilderText("report-builder.filterValueDoesNot"));
  assertCalendarDate(column, value);
  return value;
}

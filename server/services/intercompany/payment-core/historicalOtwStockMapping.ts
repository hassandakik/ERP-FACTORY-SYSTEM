import {
  hasHistoricalControlCharacter,
  historicalStockMetadata,
  normalizeStockIdentity as norm,
  type HistoricalCategory,
  type HistoricalGroup,
  type HistoricalStockMetadata,
} from "./historicalOtwStockMetadata";

type Stock = {
  id: number;
  companyId: number;
  code: string;
  name: string;
  uom: string;
  active: boolean;
  deletedAt: Date | null;
  stockGroupId?: number | null;
  categoryId?: number | null;
};
type Documents = {
  stockCatalog: readonly Stock[];
  stockGroups?: readonly HistoricalGroup[];
  stockCategories?: readonly HistoricalCategory[];
  stockAliases: readonly { companyId: number; stockItemId: number; aliasCode: string }[];
  lines: readonly { line: { id: number; poId: number; stockItemId: number; itemName: string } }[];
};
export type HistoricalStockOverride =
  | { sourceStockItemId: number; action: "existing"; targetStockItemId: number; evidence: string }
  | { sourceStockItemId: number; action: "create"; code: string; name: string; evidence: string };

export type HistoricalStockAssignment = HistoricalStockMetadata & {
  scopedIdentity?: {
    code: string;
    name: string;
    uom: string;
    aliases: string[];
    group: HistoricalStockMetadata["group"];
    groupId: number | null;
    categoryId: number | null;
  };
  originalPoLineId: number;
  erpStockItemId: number;
  erpCompanyId: number;
  originalItemName: string;
  historicalNameDiffers: boolean;
  originalCode?: string;
  originalMasterName?: string;
  reviewedMappingEvidence?: string;
  propertiesStockItemId: number | null;
  code: string;
  name: string;
  uom: string;
};
const valid = (s: Stock) => s.active && !s.deletedAt && Boolean(s.code.trim() && s.name.trim() && s.uom.trim());

/** Original destination IDs are authoritative. Only an exact code/alias + name/unit
 * match may reuse a Properties item. No matching solely by product description. */
export function historicalStockAssignments(
  d: Documents,
  poId: number,
  erpId: number,
  propertiesId: number,
  overrides: ReadonlyMap<number, HistoricalStockOverride> = new Map(),
  preserveDistinctCodes = false
): HistoricalStockAssignment[] {
  const lines = d.lines.filter((row) => row.line.poId === poId);
  if (!lines.length || lines.length > 3000) throw new Error("Original PO lines missing or too numerous");
  const byId = new Map(d.stockCatalog.map((s) => [s.id, s]));
  const properties = d.stockCatalog.filter((s) => s.companyId === propertiesId);
  const targets = new Map<number, number>();
  const createdCodes = new Map<string, number>();
  return lines
    .map(({ line }) => {
      const old = byId.get(line.stockItemId);
      if (!old || old.companyId !== erpId || !valid(old) || !line.itemName.trim())
        throw new Error("Original ERP stock item identity needs review: " + line.id);
      // The original FK is authoritative, not a historical display name. Keep
      // that original description in the linked lines and archive the drift.
      const override = overrides.get(old.id);
      const base = {
        originalPoLineId: line.id,
        erpStockItemId: old.id,
        erpCompanyId: erpId,
        originalItemName: line.itemName,
        historicalNameDiffers: norm(old.name) !== norm(line.itemName),
        originalCode: old.code,
        originalMasterName: old.name,
      };
      if (override) {
        const evidence = override.evidence.trim();
        if (evidence.length < 8 || evidence.length > 2000)
          throw new Error("Explicit article mapping requires documentary evidence");
        if (override.action === "existing") {
          const target = byId.get(override.targetStockItemId);
          assertMappingTarget(target, propertiesId, old);
          return {
            ...base,
            ...historicalStockMetadata(d, old, target, propertiesId, target.code),
            propertiesStockItemId: target.id,
            code: target.code,
            name: target.name,
            uom: target.uom,
            reviewedMappingEvidence: evidence,
          };
        }
        const { code, name } = buildStockCandidate(old, override, properties, d, propertiesId);
        return {
          ...base,
          ...historicalStockMetadata(d, old, undefined, propertiesId, code),
          propertiesStockItemId: null,
          code,
          name,
          uom: old.uom,
          reviewedMappingEvidence: evidence,
        };
      }
      const { code, target } = resolveCode(old, d, propertiesId, byId, properties);
      if (target) {
        const previous = targets.get(target.id);
        if (previous !== undefined && previous !== old.id)
          throw new Error("Multiple ERP articles map to one Properties item");
        targets.set(target.id, old.id);
      } else {
        // Same-name different-code products may be distinct, but do not create a
        // duplicate until the owner has reviewed the identity.
        if (!preserveDistinctCodes && properties.some((s) => norm(s.name) === norm(old.name)))
          throw new Error("Existing same-name Properties stock requires explicit code mapping: " + old.code);
        const previous = createdCodes.get(code);
        if (previous !== undefined && previous !== old.id) throw new Error("Ambiguous ERP stock code");
        createdCodes.set(code, old.id);
      }
      return {
        ...base,
        ...historicalStockMetadata(d, old, target, propertiesId, target?.code ?? old.code),
        propertiesStockItemId: target?.id ?? null,
        code: target?.code ?? old.code,
        name: target?.name ?? old.name,
        uom: old.uom,
      };
    })
    .sort((a, b) => a.originalPoLineId - b.originalPoLineId);
}

/** Group plans may reuse a new Properties article only for identical verified
 * code/name/UOM across different tenants. Within one tenant, two distinct
 * original IDs are still ambiguous. Existing Properties aliases are also
 * checked across all selected rows. Return the affected original item IDs,
 * never resolve conflicting codes by name or whichever row happens to be first.
 */
export function groupHistoricalStockConflicts(
  assignments: readonly HistoricalStockAssignment[],
  preserveDistinctCodes = false
): number[] {
  const groups = new Map<string, HistoricalStockAssignment[]>();
  const names = new Map<string, HistoricalStockAssignment[]>();
  const targetGroups = new Map<number, HistoricalStockAssignment[]>();
  for (const item of assignments) {
    const code = norm(item.code);
    const group = groups.get(code) ?? [];
    group.push(item);
    groups.set(code, group);
    const name = norm(item.name);
    const sameName = names.get(name) ?? [];
    sameName.push(item);
    names.set(name, sameName);
    if (item.propertiesStockItemId !== null) {
      const sameTarget = targetGroups.get(item.propertiesStockItemId) ?? [];
      sameTarget.push(item);
      targetGroups.set(item.propertiesStockItemId, sameTarget);
    }
  }
  const held = new Set<number>();
  const hold = (items: HistoricalStockAssignment[]) => items.forEach((a) => held.add(a.erpStockItemId));
  for (const group of groups.values()) {
    const identities = new Set(
      group.map((a) =>
        JSON.stringify([norm(a.name), norm(a.uom), a.propertiesStockItemId, a.category ? norm(a.category) : null])
      )
    );
    const byCompany = new Map<number, Set<number>>();
    for (const item of group) {
      const ids = byCompany.get(item.erpCompanyId) ?? new Set<number>();
      ids.add(item.erpStockItemId);
      byCompany.set(item.erpCompanyId, ids);
    }
    if (
      identities.size !== 1 ||
      ([...byCompany.values()].some((ids) => ids.size !== 1) && group.some((a) => !a.reviewedMappingEvidence))
    )
      hold(group);
  }
  if (!preserveDistinctCodes) {
    for (const group of names.values()) {
      const codes = new Set(group.map((a) => norm(a.code)));
      if (codes.size > 1 && group.some((a) => !a.reviewedMappingEvidence)) hold(group);
    }
  }
  for (const group of targetGroups.values()) {
    if (new Set(group.map((a) => norm(a.code))).size > 1) hold(group);
  }
  addHistoricalMetadataConflicts(assignments, hold);
  return [...held].sort((a, b) => a - b);
}

/** Aliases share the destination namespace with primary codes. Compare the whole plan,
 * including groups created by different destination companies. */
function addHistoricalMetadataConflicts(
  assignments: readonly HistoricalStockAssignment[],
  hold: (items: HistoricalStockAssignment[]) => void
) {
  const claims = new Map<string, HistoricalStockAssignment[]>();
  const groups = new Map<string, HistoricalStockAssignment[]>();
  const categories = new Map<string, HistoricalStockAssignment[]>();
  const add = (map: typeof claims, code: string, item: HistoricalStockAssignment) => {
    const key = norm(code);
    const rows = map.get(key) ?? [];
    rows.push(item);
    map.set(key, rows);
  };
  for (const item of assignments) {
    for (const code of [item.code, ...item.aliases]) add(claims, code, item);
    if (item.group) add(groups, item.group.code, item);
    if (item.category) add(categories, item.category, item);
  }
  for (const rows of claims.values()) {
    const identities = rows.map((a) =>
      JSON.stringify([
        a.propertiesStockItemId,
        norm(a.code),
        norm(a.name),
        norm(a.uom),
        a.category ? norm(a.category) : null,
      ])
    );
    const stockGroups = rows.flatMap((a) => (a.group ? [norm(a.group.code)] : []));
    if (new Set(identities).size > 1 || new Set(stockGroups).size > 1) hold(rows);
  }
  for (const rows of groups.values()) {
    if (new Set(rows.flatMap((a) => (a.group ? [norm(a.group.name)] : []))).size > 1) hold(rows);
  }
  for (const rows of categories.values()) {
    if (new Set(rows.map((a) => a.category)).size > 1) hold(rows);
  }
}

function resolveCode(
  old: Stock,
  d: Documents,
  propertiesId: number,
  byId: Map<number, Stock>,
  properties: Stock[]
) {
  const code = norm(old.code);
  const aliasRows = d.stockAliases.filter((a) => a.companyId === propertiesId && norm(a.aliasCode) === code);
  if (aliasRows.some((a) => byId.get(a.stockItemId)?.companyId !== propertiesId))
    throw new Error("Invalid Properties stock alias");
  const ids = new Set([
    ...properties.filter((s) => norm(s.code) === code).map((s) => s.id),
    ...aliasRows.map((a) => a.stockItemId),
  ]);
  if (ids.size > 1) throw new Error("Ambiguous Properties stock identity: " + old.code);
  const target = ids.size ? byId.get([...ids][0]) : undefined;
  if (ids.size && !target) throw new Error("Missing Properties stock identity");
  if (target && (!valid(target) || norm(target.name) !== norm(old.name) || norm(target.uom) !== norm(old.uom)))
    throw new Error("Conflicting Properties stock identity: " + old.code);
  return { code, target };
}

function buildStockCandidate(
  old: Stock,
  override: { sourceStockItemId: number; action: "create"; code: string; name: string; evidence: string },
  properties: Stock[],
  d: Documents,
  propertiesId: number
) {
  const code = old.code,
    name = override.name.trim();
  if (override.code !== code) throw new Error("New Properties article must keep its original stock code: " + code);
  if (!code || code.length > 50 || !name || name.length > 500 || hasHistoricalControlCharacter(code + name))
    throw new Error("Invalid reviewed new Properties article identity");
  if (
    properties.some((s) => norm(s.code) === norm(code)) ||
    d.stockAliases.some((a) => a.companyId === propertiesId && norm(a.aliasCode) === norm(code))
  )
    throw new Error("Reviewed new code or alias is already present in Properties");
  return { code, name };
}

function assertMappingTarget(target: Stock | undefined, propertiesId: number, old: Stock): asserts target is Stock {
  if (!target || target.companyId !== propertiesId || !valid(target) || norm(target.uom) !== norm(old.uom))
    throw new Error("Reviewed Properties article has wrong owner, status or unit");
}

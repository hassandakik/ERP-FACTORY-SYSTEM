import { groupHistoricalStockConflicts, type HistoricalStockAssignment } from "./historicalOtwStockMapping";
import { normalizeStockIdentity as norm } from "./historicalOtwStockMetadata";

type Stock = {
  id: number;
  companyId: number;
  code: string;
  name: string;
  uom: string;
  stockGroupId?: number | null;
  categoryId?: number | null;
};
type Namespace = {
  stockCatalog: readonly Stock[];
  stockAliases: readonly { companyId: number; stockItemId: number; aliasCode: string }[];
  stockGroups?: readonly { companyId: number; code: string }[];
};

/**
 * Reserve non-business storage identities only when the verified originals
 * cannot share Properties' globally unique barcode namespace. Never register a
 * contested barcode as a generic scan alias, even for one chosen source.
 * Exact original barcode/aliases remain on the immutable source-scope proof.
 */
export function planScopedHistoricalStock(
  documents: Namespace,
  propertiesId: number,
  assignments: readonly HistoricalStockAssignment[]
): Map<number, HistoricalStockAssignment> {
  const conflicts = new Set(groupHistoricalStockConflicts(assignments, true));
  const replacements = new Map<number, HistoricalStockAssignment>();
  if (conflicts.size === 0) return replacements;

  const source = new Map(documents.stockCatalog.map((item) => [item.id, item]));
  const originalAliases = new Map<number, string[]>();
  const { codes, groupLabels, groups } = groupStockCodes(documents, source, originalAliases, propertiesId, assignments);
  for (const item of assignments) {
    if (!conflicts.has(item.erpStockItemId)) continue;
    const original = source.get(item.erpStockItemId);
    if (
      !original ||
      original.companyId !== item.erpCompanyId ||
      original.code !== item.originalCode ||
      original.name !== item.originalMasterName
    )
      continue;
    const code = `IC-HIST-${item.erpCompanyId}-${item.erpStockItemId}`;
    if (codes.has(norm(code))) continue;
    let group = item.group;
    if (group && (groupLabels.get(norm(group.code))?.size ?? 0) > 1) {
      if (original.stockGroupId == null) continue;
      const groupCode = `IC-HIST-G-${item.erpCompanyId}-${original.stockGroupId}`;
      if (groups.has(norm(groupCode))) continue;
      group = { code: groupCode, name: group.name };
    }
    replacements.set(item.originalPoLineId, {
      ...item,
      code,
      group,
      name: original.name,
      uom: original.uom,
      propertiesStockItemId: null,
      aliases: [],
      scopedIdentity: {
        code: original.code,
        name: original.name,
        uom: original.uom,
        aliases: [...new Set(originalAliases.get(original.id) ?? [])].sort(),
        group: item.group,
        groupId: original.stockGroupId ?? null,
        categoryId: original.categoryId ?? null,
      },
    });
  }
  // If any required split is unavailable, keep the entire original conflict set.
  // A partially split set must not make its remaining barcode appear unambiguous.
  return replacements.size === assignments.filter((item) => conflicts.has(item.erpStockItemId)).length
    ? replacements
    : new Map();
}

function groupStockCodes(
  documents: Namespace,
  source: Map<number, Stock>,
  originalAliases: Map<number, string[]>,
  propertiesId: number,
  assignments: readonly HistoricalStockAssignment[]
) {
  for (const alias of documents.stockAliases) {
    if (source.get(alias.stockItemId)?.companyId !== alias.companyId) continue;
    const aliases = originalAliases.get(alias.stockItemId) ?? [];
    aliases.push(alias.aliasCode);
    originalAliases.set(alias.stockItemId, aliases);
  }
  const codes = new Set(
    [
      ...documents.stockCatalog.filter((item) => item.companyId === propertiesId).map((item) => item.code),
      ...documents.stockAliases.filter((alias) => alias.companyId === propertiesId).map((alias) => alias.aliasCode),
      ...assignments.flatMap((item) => [item.code, ...item.aliases]),
    ].map(norm)
  );
  const groups = new Set(
    [
      ...(documents.stockGroups ?? []).filter((group) => group.companyId === propertiesId).map((group) => group.code),
      ...assignments.flatMap((item) => (item.group ? [item.group.code] : [])),
    ].map(norm)
  );
  const groupLabels = new Map<string, Set<string>>();
  for (const { group } of assignments) {
    if (!group) continue;
    const key = norm(group.code);
    const labels = groupLabels.get(key) ?? new Set<string>();
    labels.add(norm(group.name));
    groupLabels.set(key, labels);
  }
  return { codes, groupLabels, groups };
}

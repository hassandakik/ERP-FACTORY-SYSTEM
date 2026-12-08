export type HistoricalGroup = {
  id: number;
  companyId: number;
  code: string;
  name: string;
  active: boolean;
  deletedAt: Date | null;
};
export type HistoricalAlias = {
  companyId: number;
  stockItemId: number;
  aliasCode: string;
};
type Article = {
  id: number;
  companyId: number;
  code: string;
  stockGroupId?: number | null;
};
type MetadataInput = {
  stockCatalog: readonly Article[];
  stockAliases: readonly HistoricalAlias[];
  stockGroups?: readonly HistoricalGroup[];
};
export const normalizeStockIdentity = (value: string) =>
  value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
export type HistoricalStockMetadata = {
  aliases: string[];
  group: { code: string; name: string } | null;
};

type MetadataIndex = {
  groupById: Map<number, HistoricalGroup>;
  propertiesGroups: Map<string, HistoricalGroup[]>;
  propertiesOwners: Map<string, Set<number>>;
  sourceAliases: Map<number, HistoricalAlias[]>;
};
const indexes = new WeakMap<MetadataInput, Map<number, MetadataIndex>>();

function push<K, T>(index: Map<K, T[]>, key: K, value: T) {
  const group = index.get(key) ?? [];
  group.push(value);
  index.set(key, group);
}

function metadataIndex(
  input: MetadataInput,
  propertiesId: number,
): MetadataIndex {
  const cached = indexes.get(input) ?? new Map<number, MetadataIndex>();
  indexes.set(input, cached);
  const previous = cached.get(propertiesId);
  if (previous) return previous;
  const index: MetadataIndex = {
    groupById: new Map(),
    propertiesGroups: new Map(),
    propertiesOwners: new Map(),
    sourceAliases: new Map(),
  };
  const register = (code: string, id: number) => {
    const key = normalizeStockIdentity(code);
    const owners = index.propertiesOwners.get(key) ?? new Set<number>();
    owners.add(id);
    index.propertiesOwners.set(key, owners);
  };
  for (const g of input.stockGroups ?? []) {
    index.groupById.set(g.id, g);
    if (g.companyId === propertiesId)
      push(index.propertiesGroups, normalizeStockIdentity(g.code), g);
  }
  for (const item of input.stockCatalog)
    if (item.companyId === propertiesId) register(item.code, item.id);
  for (const alias of input.stockAliases) {
    push(index.sourceAliases, alias.stockItemId, alias);
    if (alias.companyId === propertiesId)
      register(alias.aliasCode, alias.stockItemId);
  }
  cached.set(propertiesId, index);
  return index;
}

function readGroup(index: MetadataIndex, item: Article) {
  if (item.stockGroupId == null) return null;
  const group = index.groupById.get(item.stockGroupId);
  if (
    group?.companyId !== item.companyId ||
    !group.active ||
    group.deletedAt ||
    !group.code.trim() ||
    !group.name.trim()
  ) {
    throw new Error("Stock group needs review for item #" + item.id);
  }
  return { code: group.code, name: group.name };
}

export function historicalStockMetadata(
  input: MetadataInput,
  source: Article,
  target: Article | undefined,
  propertiesId: number,
  canonicalCode: string,
): HistoricalStockMetadata {
  if (/^HST-\d+-\d+-/i.test(canonicalCode))
    throw new Error(
      "Generated HST stock codes cannot be used in the original-code migration",
    );
  const index = metadataIndex(input, propertiesId);
  const group = readGroup(index, source);
  if (group) {
    const matching =
      index.propertiesGroups.get(normalizeStockIdentity(group.code)) ?? [];
    const targetGroup = target ? readGroup(index, target) : null;
    if (
      matching.length > 1 ||
      matching.some(
        (g) =>
          !g.active ||
          g.deletedAt ||
          normalizeStockIdentity(g.name) !== normalizeStockIdentity(group.name),
      ) ||
      (targetGroup &&
        normalizeStockIdentity(targetGroup.code) !==
          normalizeStockIdentity(group.code))
    ) {
      throw new Error(
        "Properties stock group conflicts with original group for item #" +
          source.id,
      );
    }
  }
  const aliases = new Map<string, string>();
  const sourceCodes = (index.sourceAliases.get(source.id) ?? [])
    .filter(
      (a) => a.companyId === source.companyId && a.stockItemId === source.id,
    )
    .map((a) => a.aliasCode);
  for (const alias of [source.code, ...sourceCodes]) {
    const key = normalizeStockIdentity(alias);
    if (key === normalizeStockIdentity(canonicalCode)) continue;
    if (!key || alias.length > 50 || /[\u0000-\u001f\u007f]/.test(alias)) {
      throw new Error("Invalid original stock alias for item #" + source.id);
    }
    const occupied = index.propertiesOwners.get(key);
    if (occupied && [...occupied].some((id) => id !== target?.id)) {
      throw new Error("Properties code or alias conflicts with " + alias);
    }
    const previous = aliases.get(key);
    if (previous === undefined || alias < previous) aliases.set(key, alias);
  }
  return {
    aliases: [...aliases]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, alias]) => alias),
    group,
  };
}

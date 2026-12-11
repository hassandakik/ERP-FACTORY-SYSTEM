export type HistoricalGroup = {
  id: number;
  companyId: number;
  code: string;
  name: string;
  active: boolean;
  deletedAt: Date | null;
};
export type HistoricalCategory = { id: number; companyId: number; name: string; active: boolean };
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
  categoryId?: number | null;
};
type MetadataInput = {
  stockCatalog: readonly Article[];
  stockAliases: readonly HistoricalAlias[];
  stockGroups?: readonly HistoricalGroup[];
  stockCategories?: readonly HistoricalCategory[];
};
export function hasHistoricalControlCharacter(value: string): boolean {
  return [...value].some((character) => {
    const code = character.charCodeAt(0);
    return code <= 31 || code === 127;
  });
}

export const normalizeStockIdentity = (value: string) =>
  value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
export type HistoricalStockMetadata = {
  aliases: string[];
  group: { code: string; name: string } | null;
  category?: string;
};

type MetadataIndex = {
  groupById: Map<number, HistoricalGroup>;
  categoryById: Map<number, HistoricalCategory>;
  propertiesCategories: Map<string, HistoricalCategory[]>;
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

function metadataIndex(input: MetadataInput, propertiesId: number): MetadataIndex {
  const cached = indexes.get(input) ?? new Map<number, MetadataIndex>();
  indexes.set(input, cached);
  const previous = cached.get(propertiesId);
  if (previous) return previous;
  const index: MetadataIndex = {
    groupById: new Map(),
    categoryById: new Map(),
    propertiesCategories: new Map(),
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
    if (g.companyId === propertiesId) push(index.propertiesGroups, normalizeStockIdentity(g.code), g);
  }
  for (const category of input.stockCategories ?? []) {
    index.categoryById.set(category.id, category);
    if (category.companyId === propertiesId)
      push(index.propertiesCategories, normalizeStockIdentity(category.name), category);
  }
  for (const item of input.stockCatalog) if (item.companyId === propertiesId) register(item.code, item.id);
  for (const alias of input.stockAliases) {
    push(index.sourceAliases, alias.stockItemId, alias);
    if (alias.companyId === propertiesId) register(alias.aliasCode, alias.stockItemId);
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

function readCategory(index: MetadataIndex, item: Article): HistoricalCategory | null {
  if (item.categoryId == null) return null;
  const category = index.categoryById.get(item.categoryId);
  if (
    category?.companyId !== item.companyId ||
    !category.active ||
    !category.name.trim() ||
    hasHistoricalControlCharacter(category.name)
  ) {
    throw new Error("Stock category needs review for item #" + item.id);
  }
  return category;
}

function requiredCategory(index: MetadataIndex, source: Article, target: Article | undefined): string | undefined {
  const category = readCategory(index, source);
  const existingCategory = target ? readCategory(index, target) : null;
  const key = category ? normalizeStockIdentity(category.name) : null;
  const matches = key ? (index.propertiesCategories.get(key) ?? []) : [];
  if (
    matches.length > 1 ||
    matches.some((candidate) => !candidate.active || candidate.name !== category?.name) ||
    (target && (existingCategory?.name ?? null) !== (category?.name ?? null))
  ) {
    throw new Error("Properties category conflicts with original category for item #" + source.id);
  }
  return category?.name;
}

export function historicalStockMetadata(
  input: MetadataInput,
  source: Article,
  target: Article | undefined,
  propertiesId: number,
  canonicalCode: string
): HistoricalStockMetadata {
  if (/^HST-\d+-\d+-/i.test(canonicalCode))
    throw new Error("Generated HST stock codes cannot be used in the original-code migration");
  const index = metadataIndex(input, propertiesId);
  const group = readGroup(index, source);
  const category = requiredCategory(index, source, target);
  if (group) {
    const matching = index.propertiesGroups.get(normalizeStockIdentity(group.code)) ?? [];
    const targetGroup = target ? readGroup(index, target) : null;
    if (
      matching.length > 1 ||
      matching.some(
        (g) => !g.active || g.deletedAt || normalizeStockIdentity(g.name) !== normalizeStockIdentity(group.name)
      ) ||
      (targetGroup && normalizeStockIdentity(targetGroup.code) !== normalizeStockIdentity(group.code))
    ) {
      throw new Error("Properties stock group conflicts with original group for item #" + source.id);
    }
  }
  const aliases = new Map<string, string>();
  const sourceCodes = (index.sourceAliases.get(source.id) ?? [])
    .filter((a) => a.companyId === source.companyId && a.stockItemId === source.id)
    .map((a) => a.aliasCode);
  for (const alias of [source.code, ...sourceCodes]) {
    const key = normalizeStockIdentity(alias);
    if (key === normalizeStockIdentity(canonicalCode)) continue;
    if (!key || alias.length > 50 || hasHistoricalControlCharacter(alias)) {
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
    aliases: [...aliases].sort(([a], [b]) => a.localeCompare(b)).map(([, alias]) => alias),
    group,
    ...(category !== undefined ? { category } : {}),
  };
}

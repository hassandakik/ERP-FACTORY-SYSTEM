import type { MhdMatches } from "@shared/mhdInventory";

export interface MhdIdentity {
  id: number;
  companyId: number;
  code: string;
  aliases: string[];
}

// Keep prefixes, punctuation and leading zeroes. Never infer a match from a name.
function keys(item: MhdIdentity) {
  return new Set([item.code, ...item.aliases].map((code) => code.trim().toUpperCase()).filter(Boolean));
}

function indexItems(items: MhdIdentity[]) {
  const index = new Map<string, Set<number>>();
  for (const item of items) {
    for (const key of keys(item)) {
      const ids = index.get(key) ?? new Set<number>();
      ids.add(item.id);
      index.set(key, ids);
    }
  }
  return index;
}

function candidates(source: MhdIdentity, index: ReturnType<typeof indexItems>) {
  const ids = new Set<number>();
  for (const key of keys(source)) {
    for (const id of index.get(key) ?? []) ids.add(id);
  }
  return ids;
}

export function matchMhdItems(sourceCompanyId: number, selected: number[], rows: MhdIdentity[]): MhdMatches {
  const sources = rows.filter((row) => row.companyId === sourceCompanyId);
  const sourceIndex = indexItems(sources);
  const items: MhdMatches["items"] = {};
  for (const source of sources) items[source.id] = {};
  for (const companyId of selected) {
    const targets = rows.filter((row) => row.companyId === companyId);
    const index = indexItems(targets);
    // Reject reverse collisions too, so two inventory lines cannot claim the same sale.
    const ambiguous = new Set(targets.filter((t) => candidates(t, sourceIndex).size > 1).map((t) => t.id));
    for (const source of sources) {
      if (companyId === sourceCompanyId) {
        items[source.id][companyId] = source.id;
        continue;
      }
      const ids = candidates(source, index);
      const [id] = ids;
      if (id !== undefined) items[source.id][companyId] = ids.size === 1 && !ambiguous.has(id) ? id : "conflict";
    }
  }
  return { sourceCompanyId, items };
}

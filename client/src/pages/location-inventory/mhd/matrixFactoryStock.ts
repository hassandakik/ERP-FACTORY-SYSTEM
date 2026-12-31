import type { MhdFactoryLink } from "@shared/mhdInventory";

type MatrixRow = { key: string; itemRefs: ReadonlyMap<number, ReadonlySet<number>> };
type Links = Record<number, Record<number, MhdFactoryLink>>;

// Resolve before filters/pagination so a factory product cannot count twice on distinct rows.
export function matrixFactoryStock(rows: readonly MatrixRow[], links: Links) {
  const values = new Map<string, MhdFactoryLink>();
  const owners = new Map<number, Set<string>>();
  for (const row of rows) {
    const products = new Map<number, number>();
    let conflict = false;
    for (const [companyId, itemIds] of row.itemRefs) {
      for (const itemId of itemIds) {
        const link = links[companyId]?.[itemId];
        if (link === "conflict") conflict = true;
        else if (link) {
          if (products.has(link.productId) && products.get(link.productId) !== link.quantity) conflict = true;
          products.set(link.productId, link.quantity);
          const keys = owners.get(link.productId) ?? new Set<string>();
          keys.add(row.key);
          owners.set(link.productId, keys);
        }
      }
    }
    if (conflict || products.size > 1) values.set(row.key, "conflict");
    else if (products.size === 1) {
      const [productId, quantity] = [...products][0];
      values.set(row.key, { productId, quantity });
    }
  }
  for (const keys of owners.values()) {
    if (keys.size > 1) for (const key of keys) values.set(key, "conflict");
  }
  return values;
}

export function matrixFactoryTotal(
  rows: readonly Pick<MatrixRow, "key">[],
  values: ReadonlyMap<string, MhdFactoryLink>
) {
  let matched = 0;
  let quantity = 0;
  const seen = new Set<number>();
  for (const row of rows) {
    const link = values.get(row.key);
    if (link && link !== "conflict" && !seen.has(link.productId)) {
      seen.add(link.productId);
      matched++;
      quantity += link.quantity;
    }
  }
  return { matched, quantity, partial: matched !== rows.length };
}

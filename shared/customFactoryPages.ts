import { FACTORY_ACCESS_REGISTRY, factoryPageAllowsRole, hasFactoryPageKey } from "./factoryAccessRegistry";

export const customFactoryPages = FACTORY_ACCESS_REGISTRY.filter((page) => factoryPageAllowsRole(page, "Normal User"));
const allowed = new Set(customFactoryPages.map((page) => page.key));

export function validCustomFactoryPages(keys: readonly string[]): boolean {
  return new Set(keys).size === keys.length && keys.every((key) => allowed.has(key));
}

/** An empty explicit allowlist means no factory pages, never full access. */
export function applyCustomFactoryPageRestriction(pageKeys: string[], restriction?: readonly string[]) {
  if (restriction === undefined) return { fullAccess: pageKeys.length === 0, pageKeys };
  const selected = new Set(restriction);
  return {
    fullAccess: false,
    pageKeys: customFactoryPages
      .filter((page) => selected.has(page.key) && (!pageKeys.length || hasFactoryPageKey(page, pageKeys)))
      .map((page) => page.key),
  };
}

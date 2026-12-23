/** Page code of each tab of a hub page, by the value the tab has in the address. */
type TabImports = Readonly<Record<string, () => Promise<unknown>>>;

interface HubTabs {
  /** Address parameters that may name the tab, current one first (see useHubQueryState). */
  keys: readonly string[];
  imports: TabImports;
  /** Tab shown when the address names none. Leave out when it depends on the user. */
  defaultTab?: string;
}

function openTabImport({ keys, imports, defaultTab }: HubTabs): (() => Promise<unknown>) | undefined {
  const params = new URLSearchParams(window.location.search);
  const named = keys.map((key) => params.get(key)).find((value) => value !== null && Object.hasOwn(imports, value));
  const tab = named ?? defaultTab;
  return tab === undefined ? undefined : imports[tab];
}

/**
 * Loads a hub page together with the code of the tab the address opens, instead
 * of finding out about the tab only after the hub has arrived.
 *
 * Only code is fetched early: the hub still decides which tabs the user may see,
 * and a tab's data requests still start only when the hub shows that tab. A failed
 * early import is left to the hub's own lazyRetry, which loads the same file again.
 */
export function importWithOpenTab<T>(importHub: () => Promise<T>, tabs: HubTabs): () => Promise<T> {
  return () => {
    openTabImport(tabs)?.().catch(() => undefined);
    return importHub();
  };
}

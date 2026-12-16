import { useCallback, useEffect, useState } from "react";

type HubQueryStateOptions<T extends string> = {
  key: "section" | "tab" | "mode";
  allowedValues: readonly T[];
  /**
   * All values understood by this hub, including values currently restricted.
   * This lets the hook scrub stale legacy hashes such as #pending even when
   * "pending" is no longer in allowedValues.
   */
  knownValues?: readonly T[];
  defaultValue: T;
  clearKeys?: readonly string[];
  omitDefault?: boolean;
  /** Defer URL reads and writes until the permitted choices are known. */
  enabled?: boolean;
  /** An old key that may also hold child state. Migrate only recognized parent values. */
  legacyQueryKey?: "section" | "tab" | "mode";
  /** A child only owns the URL while its parent section matches the location. */
  parentSection?: string;
};

function fallbackValue<T extends string>(allowedValues: readonly T[], defaultValue: T): T {
  if (allowedValues.includes(defaultValue)) return defaultValue;
  return allowedValues[0] ?? defaultValue;
}

function readLegacyHash<T extends string>(
  url: URL,
  key: "section" | "tab" | "mode",
  knownValues: readonly T[]
): T | null {
  if (!url.hash) return null;

  let rawHash: string;
  try {
    rawHash = decodeURIComponent(url.hash.slice(1));
  } catch {
    return null;
  }
  if (!rawHash || rawHash === "main-content") return null;

  if (knownValues.includes(rawHash as T)) return rawHash as T;

  const hashParams = new URLSearchParams(rawHash);
  const keyedValue = hashParams.get(key);
  return keyedValue && knownValues.includes(keyedValue as T) ? (keyedValue as T) : null;
}

function replaceBrowserUrl(url: URL) {
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
}

function decodeValueKey<T extends string>(valueKey: string): T[] {
  return valueKey ? (valueKey.split("\u0000") as T[]) : [];
}

const pendingNavigationSyncs = new Map<() => void, boolean>();
let navigationSyncTimer: ReturnType<typeof setTimeout> | undefined;

function queueNavigationSync(sync: () => void, isChild: boolean) {
  pendingNavigationSyncs.set(sync, isChild);
  if (navigationSyncTimer !== undefined) return;
  navigationSyncTimer = setTimeout(() => {
    navigationSyncTimer = undefined;
    // Canonicalize parent sections before their children read the URL.
    const syncs = [...pendingNavigationSyncs].sort(([, left], [, right]) => Number(left) - Number(right));
    pendingNavigationSyncs.clear();
    for (const [run] of syncs) run();
  }, 0);
}

export function canonicalizeHubLocation<T extends string>(options: HubQueryStateOptions<T>): T {
  const fallback = fallbackValue(options.allowedValues, options.defaultValue);
  if (typeof window === "undefined" || options.enabled === false) return fallback;

  const url = new URL(window.location.href);
  if (options.parentSection && url.searchParams.get("section") !== options.parentSection) return fallback;

  const knownValues = options.knownValues ?? options.allowedValues;
  const rawQueryValue = url.searchParams.get(options.key);
  const legacyKey = options.legacyQueryKey === options.key ? undefined : options.legacyQueryKey;
  const rawLegacyValue = legacyKey ? url.searchParams.get(legacyKey) : null;
  const legacyQueryValue =
    rawLegacyValue !== null && knownValues.includes(rawLegacyValue as T) ? (rawLegacyValue as T) : null;
  const resolveQueryState = () => {
    const legacyHashValue =
      readLegacyHash(url, options.key, knownValues) ?? (legacyKey ? readLegacyHash(url, legacyKey, knownValues) : null);
    const requestedValue = rawQueryValue ?? legacyQueryValue ?? legacyHashValue;

    const requestedAllowed = requestedValue !== null && options.allowedValues.includes(requestedValue as T);
    const nextValue = requestedAllowed ? (requestedValue as T) : fallback;
    return { nextValue, legacyHashValue };
  };
  const { nextValue, legacyHashValue } = resolveQueryState();
  let changed = false;

  if (legacyKey && legacyQueryValue !== null) {
    url.searchParams.delete(legacyKey);
    changed = true;
  }

  if (options.allowedValues.length === 0) {
    if (url.searchParams.has(options.key)) {
      url.searchParams.delete(options.key);
      changed = true;
    }
  } else {
    const omit = options.omitDefault && nextValue === options.defaultValue;
    if (omit) {
      if (url.searchParams.has(options.key)) {
        url.searchParams.delete(options.key);
        changed = true;
      }
    } else if (url.searchParams.get(options.key) !== nextValue) {
      url.searchParams.set(options.key, nextValue);
      changed = true;
    }
  }

  // Hash-based tab navigation is legacy. Once recognized, remove it so it
  // cannot compete with the permission-filtered query state.
  if (legacyHashValue !== null) {
    url.hash = "";
    changed = true;
  }

  if (changed) replaceBrowserUrl(url);
  return nextValue;
}

export function useHubQueryState<T extends string>(options: HubQueryStateOptions<T>) {
  const {
    key,
    allowedValues,
    knownValues = allowedValues,
    defaultValue,
    clearKeys = [],
    omitDefault = false,
    enabled = true,
    legacyQueryKey,
    parentSection,
  } = options;

  const allowedValuesKey = allowedValues.join("\u0000");
  const knownValuesKey = knownValues.join("\u0000");
  const clearKeysKey = clearKeys.join("\u0000");

  const [value, setValue] = useState<T>(() =>
    canonicalizeHubLocation({
      key,
      allowedValues,
      knownValues,
      defaultValue,
      clearKeys,
      omitDefault,
      enabled,
      legacyQueryKey,
      parentSection,
    })
  );

  useEffect(() => {
    if (!enabled) return;
    const effectAllowedValues = decodeValueKey<T>(allowedValuesKey);
    const effectKnownValues = decodeValueKey<T>(knownValuesKey);
    const effectClearKeys = decodeValueKey<string>(clearKeysKey);
    const syncFromLocation = () =>
      setValue(
        canonicalizeHubLocation({
          key,
          allowedValues: effectAllowedValues,
          knownValues: effectKnownValues,
          defaultValue,
          clearKeys: effectClearKeys,
          omitDefault,
          legacyQueryKey,
          parentSection,
        })
      );

    syncFromLocation();

    // wouter dispatches "pushState" for in-app navigation, so a sidebar or
    // command-palette link to another tab of the mounted hub switches it.
    // Navigation events also reach a hub that is about to unmount (another
    // page, or a sibling section of a parent hub). Syncing is deferred until
    // React has committed the new route, and skipped once this hub is gone or
    // the path is no longer its own, so it never rewrites another hub's URL.
    const ownPathname = window.location.pathname;
    let mounted = true;
    const syncOnOwnPath = () => {
      if (mounted && window.location.pathname === ownPathname) syncFromLocation();
    };
    const onNavigate = () => queueNavigationSync(syncOnOwnPath, Boolean(parentSection));
    const events = ["popstate", "hashchange", "pushState"] as const;
    for (const event of events) window.addEventListener(event, onNavigate);
    return () => {
      mounted = false;
      pendingNavigationSyncs.delete(syncOnOwnPath);
      if (pendingNavigationSyncs.size === 0 && navigationSyncTimer !== undefined) {
        clearTimeout(navigationSyncTimer);
        navigationSyncTimer = undefined;
      }
      for (const event of events) window.removeEventListener(event, onNavigate);
    };
  }, [
    key,
    defaultValue,
    allowedValuesKey,
    knownValuesKey,
    clearKeysKey,
    omitDefault,
    enabled,
    legacyQueryKey,
    parentSection,
  ]);

  const updateValue = useCallback(
    (nextValue: T) => {
      if (!enabled) return;
      const currentAllowedValues = decodeValueKey<T>(allowedValuesKey);
      const currentKnownValues = decodeValueKey<T>(knownValuesKey);
      const currentClearKeys = decodeValueKey<string>(clearKeysKey);

      if (!currentAllowedValues.includes(nextValue)) {
        // Programmatic callers cannot select a value the current user cannot see.
        setValue(fallbackValue(currentAllowedValues, defaultValue));
        return;
      }

      const url = new URL(window.location.href);
      if (parentSection && url.searchParams.get("section") !== parentSection) return;

      setValue(nextValue);
      if (omitDefault && nextValue === defaultValue) {
        url.searchParams.delete(key);
      } else {
        url.searchParams.set(key, nextValue);
      }

      for (const clearKey of currentClearKeys) {
        url.searchParams.delete(clearKey);
      }

      // Once a hub uses canonical query state, discard any recognized legacy
      // tab/section hash so a stale hash cannot reopen a restricted child.
      if (
        readLegacyHash(url, key, currentKnownValues) !== null ||
        (legacyQueryKey && readLegacyHash(url, legacyQueryKey, currentKnownValues) !== null)
      ) {
        url.hash = "";
      }

      replaceBrowserUrl(url);
    },
    [
      key,
      allowedValuesKey,
      knownValuesKey,
      defaultValue,
      clearKeysKey,
      omitDefault,
      enabled,
      legacyQueryKey,
      parentSection,
    ]
  );

  return [value, updateValue] as const;
}

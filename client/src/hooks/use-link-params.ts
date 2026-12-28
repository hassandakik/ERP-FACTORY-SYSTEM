import { useEffect, useState } from "react";

/**
 * Reads filters another page passed in the link (for example `?stock=low`) once, when the
 * page opens, then drops them from the address. A refresh or a return to the page therefore
 * starts from the page's own defaults, never from an old link.
 */
export function useLinkParams<const K extends string>(names: readonly K[]): Readonly<Record<K, string | null>> {
  const [values] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return Object.fromEntries(names.map((name) => [name, params.get(name)])) as Record<K, string | null>;
  });
  const [linkNames] = useState(names);
  useEffect(() => {
    const url = new URL(window.location.href);
    const present = linkNames.filter((name) => url.searchParams.has(name));
    if (present.length === 0) return;
    for (const name of present) url.searchParams.delete(name);
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }, [linkNames]);
  return values;
}

/** A `yyyy-MM-dd` date from a link, or null when it is missing or not a real date. */
export function linkedDate(value: string | null): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) ? value : null;
}

/** A record id from a link as a form value, or "" when it is missing or not a plain number. */
export function linkedId(value: string | null): string {
  return value !== null && /^\d+$/.test(value) ? value : "";
}

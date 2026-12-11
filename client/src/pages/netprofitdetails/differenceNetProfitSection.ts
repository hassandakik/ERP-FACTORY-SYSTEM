import type { AccountItem, BreakdownItem } from "./NetPositionSidePanel";

function differenceRows(closing: AccountItem[], opening: AccountItem[]): AccountItem[] {
  const key = (a: AccountItem) => `${a.id ?? ""}|${a.code}|${a.name}|${a.category}`;
  const old = new Map(opening.map((a) => [key(a), a.value]));
  const seen = new Set<string>();
  const rows = closing.map((a) => {
    const k = key(a);
    seen.add(k);
    return { ...a, value: Math.round((a.value - (old.get(k) ?? 0)) * 100) / 100 };
  });
  for (const a of opening)
    if (!seen.has(key(a))) {
      rows.push({ ...a, value: -a.value });
    }
  return rows.filter((a) => Math.abs(a.value) >= 0.005);
}

/** Equity may have no breakdown. Repeated names use the first opening entry. */
export function differenceNetProfitSection<
  T extends { total: number; breakdown?: BreakdownItem[]; accounts: AccountItem[] },
>(closing: T, opening: T): T {
  const change = {
    ...closing,
    total: Math.round((closing.total - opening.total) * 100) / 100,
    accounts: differenceRows(closing.accounts, opening.accounts),
  };
  if (!closing.breakdown) return change;
  const openingValues = new Map<string, number>();
  for (const item of opening.breakdown ?? []) {
    if (!openingValues.has(item.name)) openingValues.set(item.name, item.value);
  }
  const closingNames = new Set(closing.breakdown.map((item) => item.name));
  const breakdown = closing.breakdown.map((item) => ({
    ...item,
    value: Math.round((item.value - (openingValues.get(item.name) ?? 0)) * 100) / 100,
  }));
  // A fully consumed stock balance (or any closed category) is absent from
  // the closing snapshot. Its decrease must remain in the period breakdown.
  for (const [name, value] of openingValues) {
    if (!closingNames.has(name) && Math.abs(value) >= 0.005) {
      breakdown.push({ name, value: Math.round(-value * 100) / 100 });
    }
  }
  return { ...change, breakdown };
}

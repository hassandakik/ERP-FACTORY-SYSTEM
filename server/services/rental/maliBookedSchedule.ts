import { sha256Hex } from "../../lib/sha256";
import { originalZakariaSnapshot } from "./zakariaRentPeriod";

export type RentSource = {
  contract: number;
  voucher: number;
  entry: number;
  cash: number;
  paid: string;
  cents: number;
  unit: number;
  name: string;
  start: string;
  cfa: number;
  account: number;
  count: number;
};

export function verifyRentSources(rows: RentSource[]) {
  // Only the exact reviewed snapshot may be installed. Unrelated environments fail closed.
  const digest = sha256Hex(JSON.stringify(rows.map(originalZakariaSnapshot)));
  if (digest !== "dbc4e90ee1a1c3b0d3ec91aa621b864c1aec2aa6243a675f1caa659749f137cb") {
    throw new Error("Rent source snapshot changed");
  }
}

export function maliBookedSchedule(sources: RentSource[]) {
  const offsets = new Map<number, number>();
  return sources.map(({ contract, voucher, entry, cash, paid, cents, count, unit, name, start, cfa, account }) => {
    const offset = offsets.get(contract) ?? 0;
    offsets.set(contract, offset + count);
    const [y, m, d] = start.split("-").map(Number);
    const part = Math.round(cents / count);
    const months = Array.from({ length: count }, (_, index) => {
      const date = new Date(Date.UTC(y, m - 1 + offset + index, d));
      const year = date.getUTCFullYear();
      const month = date.getUTCMonth() + 1;
      const end = new Date(Date.UTC(year, month, d - 1)).toISOString().slice(0, 10);
      const usd = index === count - 1 ? cents - part * index : part;
      return { year, month, end, usd };
    });
    return { contract, voucher, entry, cash, paid, cents, unit, name, start, cfa, account, months };
  });
}

export type BookedSource = ReturnType<typeof maliBookedSchedule>[number];
export type BookedMonth = BookedSource["months"][number];

// Split a contractual month by actual occupied days. The last calendar
// month receives the exact residual, never a second independently rounded sum.
export function calendarShares(m: BookedMonth) {
  const last = new Date(Date.UTC(m.year, m.month, 0));
  const cutoff = last.toISOString().slice(0, 10);
  if (m.end === cutoff) return [{ date: cutoff, cents: m.usd }];
  const days = last.getUTCDate();
  const tailDays = Number(m.end.slice(8));
  const first = Math.round((m.usd * (days - tailDays)) / days);
  return [
    { date: cutoff, cents: first },
    { date: new Date(Date.UTC(m.year, m.month + 1, 0)).toISOString().slice(0, 10), cents: m.usd - first },
  ];
}

// Both generic voucher mutations and standalone reversals use this RENT identity.
export function bookedRentVoucherNumber(date: string, key: string) {
  const suffix = sha256Hex("mali-booked-rent:" + key).slice(0, 20);
  return `RENT-${date.replace(/-/g, "")}-${suffix}`;
}

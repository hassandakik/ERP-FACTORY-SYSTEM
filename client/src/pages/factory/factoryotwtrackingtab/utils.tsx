/**
 * Pure helpers and lookup tables for the FactoryOtwTrackingTab page.
 *
 * Extracted from FactoryOtwTrackingTab.tsx during the Phase 4 god-file split.
 */

import { currencySymbol } from "@shared/currencyCatalog";
import type { ContainerWithSupplier } from "./types";
import { formatNumber } from "@/lib/format/numbers";

// ── Currency helpers ────────────────────────────────────────────────────────

export function num(v: string | null | undefined): number {
  const n = parseFloat(v ?? "");
  return isNaN(n) ? 0 : n;
}

/** A foreign cost with its sign. US dollars use formatUsd. */
export function fmtAmt(symbol: string, amount: number): string {
  if (amount === 0) return "—";
  return `${symbol} ${formatNumber(amount, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function containerCost(c: ContainerWithSupplier): { symbol: string; amount: number } {
  const ccy = c.currencyCode || "USD";
  const symbol = currencySymbol(ccy);
  const amount = num(c.finalPayableAmount) > 0 ? num(c.finalPayableAmount) : num(c.ratePerKg) * num(c.totalKg);
  return { symbol, amount };
}

export function calcDelayDays(c: ContainerWithSupplier): number {
  if (!c.arrivalDate) return 0;
  const plain = c.arrivalDate.slice(0, 10);
  const parts = plain.split("-").map(Number);
  if (parts.length < 3 || parts.some(isNaN)) return 0;
  const [y, m, day] = parts;
  const eta = new Date(y, m - 1, day);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.floor((today.getTime() - eta.getTime()) / 86400000);
  return diff > 0 ? diff : 0;
}

export function isOverdue(c: ContainerWithSupplier): boolean {
  return calcDelayDays(c) > 0;
}

// ── Summary Card (mirrors ERP SummaryCard) ───────────────────────────────────

import type { LogEntry } from "../types";
import { localDayOf } from "../utils";

/** Movements grouped by local calendar day, newest day first. */
export function groupByDay(entries: LogEntry[]): [string, LogEntry[]][] {
  const groups: Record<string, LogEntry[]> = {};
  for (const entry of entries) {
    const day = localDayOf(entry.createdAt);
    (groups[day] ??= []).push(entry);
  }
  return Object.entries(groups).sort(([a], [b]) => b.localeCompare(a));
}

/** IN and OUT pieces (and values) of a set of movements; ADJUST is shown but not summed. */
export function movementTotals(entries: LogEntry[]) {
  let inPcs = 0,
    outPcs = 0,
    inVal = 0,
    outVal = 0;
  for (const entry of entries) {
    const pieces = Number(entry.pieces) || 0;
    if (entry.action === "IN") {
      inPcs += pieces;
      inVal += parseFloat(entry.totalValue || "0");
    }
    if (entry.action === "OUT") {
      outPcs += pieces;
      outVal += parseFloat(entry.totalValue || "0");
    }
  }
  return { inPcs, outPcs, inVal, outVal, net: inPcs - outPcs };
}

export function dayTotal(entries: LogEntry[]) {
  const { inPcs, outPcs, net } = movementTotals(entries);
  return { inPcs, outPcs, net };
}

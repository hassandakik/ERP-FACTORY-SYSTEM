import type { MhdRow } from "./MhdCoverage";
import { z } from "zod";
import { locationInventoryText } from "@/i18n/catalog/location-inventory";

const line = z.object({
  stockItemId: z.number().int().positive(),
  stockItemName: z.string(),
  stockItemCode: z.string(),
  article: z.string().optional(),
  price: z.string().optional(),
  qty: z.number().int().positive().max(999999999),
});
const schema = z.object({
  id: z.string(),
  name: z.string().max(100),
  customer: z.number().int().positive().optional(),
  destination: z.string().optional(),
  revision: z.string(),
  updated: z.number(),
  lines: z.record(z.string(), line),
});
export type Draft = z.infer<typeof schema> & { recovery?: { tab: string; updated: number } };

export function newDraft(): Draft {
  return { id: crypto.randomUUID(), revision: "", updated: 0, name: "", lines: {} };
}
export function setQuantity(draft: Draft, row: MhdRow, qty: number) {
  const lines = { ...draft.lines };
  const { stockItemId, stockItemName, stockItemCode } = row;
  if (qty === 0) delete lines[stockItemId];
  else lines[stockItemId] = line.parse({ ...lines[stockItemId], stockItemId, stockItemName, stockItemCode, qty });
  return { ...draft, lines };
}
export function draftTotals(draft: Draft) {
  let bales = 0,
    kg = 0,
    unknown = 0;
  const lines = Object.values(draft.lines);
  for (const item of lines) {
    bales += item.qty;
    const weights = [...item.stockItemName.matchAll(/(\d+(?:[.,]\d+)?)\s*kgs?\b/gi)];
    const weight = weights.length === 1 ? Number(weights[0][1].replace(",", ".")) : 0;
    if (weight > 0) kg += item.qty * weight;
    else unknown += item.qty;
  }
  return { items: lines.length, bales, kg, unknown };
}
export function draftScope(user: string, company: number) {
  return "mhd:v1:" + encodeURIComponent(user) + ":" + company + ":";
}
function read(key: string) {
  const raw = localStorage.getItem(key);
  return raw === null ? null : schema.parse(JSON.parse(raw));
}
export function listDrafts(scope: string) {
  const drafts: Draft[] = [];
  const recovery: Draft[] = [];
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith(scope)) continue;
    let draft: Draft | null;
    try {
      draft = read(key);
    } catch (error) {
      if (error instanceof SyntaxError || error instanceof z.ZodError) continue;
      throw error;
    }
    if (!draft) continue;
    if (key.startsWith(scope + "pending:"))
      recovery.push({ ...draft, recovery: { tab: key.slice((scope + "pending:").length), updated: draft.updated } });
    else drafts.push(draft);
  }
  // Recovery copies are never allowed to overwrite another tab's work.
  for (const d of recovery) {
    if (
      !drafts.some(
        (saved) =>
          saved.id === d.id &&
          saved.updated >= d.updated &&
          JSON.stringify(saved.lines) === JSON.stringify(d.lines) &&
          saved.name === d.name &&
          saved.customer === d.customer &&
          saved.destination === d.destination
      )
    ) {
      drafts.push({
        ...d,
        id: crypto.randomUUID(),
        revision: "",
        name: ("Recovered · " + (d.name || locationInventoryText("location-inventory.proforma"))).slice(0, 100),
      });
    }
  }
  return drafts.sort((a, b) => b.updated - a.updated);
}
export function checkpoint(scope: string, tab: string, draft: Draft) {
  localStorage.setItem(scope + "pending:" + tab, JSON.stringify(draft));
}
export async function commitDraft(scope: string, tab: string, draft: Draft) {
  const commit = () => {
    const stored = read(scope + draft.id);
    const conflict = (stored?.revision ?? "") !== draft.revision;
    const saved = {
      ...draft,
      recovery: undefined,
      id: conflict ? crypto.randomUUID() : draft.id,
      revision: crypto.randomUUID(),
      updated: Date.now(),
      name: conflict
        ? ("Copy · " + (draft.name || locationInventoryText("location-inventory.proforma"))).slice(0, 100)
        : draft.name,
    };
    localStorage.setItem(scope + saved.id, JSON.stringify(saved));
    if (draft.recovery) {
      const key = scope + "pending:" + draft.recovery.tab;
      if (read(key)?.updated === draft.recovery.updated) localStorage.removeItem(key);
    }
    const pending = read(scope + "pending:" + tab);
    if (
      pending?.updated === draft.updated &&
      pending.id === draft.id &&
      JSON.stringify(pending.lines) === JSON.stringify(draft.lines) &&
      pending.name === draft.name &&
      pending.customer === draft.customer &&
      pending.destination === draft.destination
    )
      localStorage.removeItem(scope + "pending:" + tab);
    return { saved, conflict };
  };
  return navigator.locks ? navigator.locks.request(scope, commit) : commit();
}

export async function deleteDraft(scope: string, draft: Draft, discard: () => boolean) {
  const remove = () => {
    const recovery = draft.recovery;
    const key = scope + (recovery ? "pending:" + recovery.tab : draft.id);
    const stored = read(key);
    if (!stored || (recovery ? stored.updated !== recovery.updated : stored.revision !== draft.revision)) return false;
    if (!discard()) return false;
    if (!recovery) localStorage.setItem("delete:" + scope + draft.id, draft.revision);
    localStorage.removeItem(key);
    return true;
  };
  return navigator.locks ? navigator.locks.request(scope, remove) : remove();
}

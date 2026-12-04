export type Variant = {
  variantId: number;
  rowNumber: number;
  barcode: string;
  name: string;
  category: string;
  color: string;
  size: string;
  quantity: number;
  value: string;
};
export type Sack = {
  sackId: number;
  sackReference: string;
  version: number;
  sourceLocationId: number;
  destinationLocationId: number | null;
  originalQuantity: number;
  originalValue: string;
  remainingQuantity: number;
  remainingValue: string;
  priorQuantity: number;
  priorValue: string;
  variants: Variant[];
};
export type Preview = { sacks: Sack[]; destinations: Array<{ id: number; name: string }>; offloadAvailable: boolean };
export type Choice = { mode: "all" | "partial"; quantities: Record<number, string> };
export type Selection =
  | { sackId: number; expectedVersion: number; mode: "all" }
  | { sackId: number; expectedVersion: number; mode: "partial"; lines: Array<{ variantId: number; quantity: number }> };
export type Payload = { companyId: number; idempotencyKey: string; toLocationId: number; sacks: Selection[] };
export type Event = {
  operationId: number;
  sackId: number;
  sackReference: string;
  fromLocationId: number;
  toLocationId: number;
  movedQuantity: number;
  movedValue: string;
  bookedValue: string;
  remainingQuantity: number;
  voucherId: number | null;
  offloadDate: string;
};
export type Result = {
  operationId: number;
  toLocationId: number;
  movedQuantity: number;
  movedValue: string;
  sacks: Event[];
  replayed: boolean;
};
export const initial = (): Choice => ({ mode: "all", quantities: {} });

function selectPartial(sack: Sack, choice: Choice) {
  const lines = [];
  let valid = true,
    total = 0;
  for (const variant of sack.variants) {
    const raw = choice.quantities[variant.variantId] ?? "";
    if (!raw) continue;
    const quantity = Number(raw);
    if (!/^\d+$/.test(raw) || !Number.isSafeInteger(quantity) || quantity > variant.quantity) {
      valid = false;
      continue;
    }
    if (quantity > 0) {
      lines.push({ variantId: variant.variantId, quantity });
      total += quantity;
    }
  }
  return { lines, total, valid: valid && lines.length > 0 };
}

export function offloadSelection(sacks: Sack[], choices: Record<number, Choice>) {
  let total = 0,
    valid = sacks.length > 0;
  const selections: Selection[] = [];
  for (const sack of sacks) {
    const choice = choices[sack.sackId] ?? initial();
    if (!sack.remainingQuantity) {
      valid = false;
      continue;
    }
    const source = { sackId: sack.sackId, expectedVersion: sack.version };
    if (choice.mode === "all") {
      total += sack.remainingQuantity;
      selections.push({ ...source, mode: "all" });
      continue;
    }
    const partial = selectPartial(sack, choice);
    total += partial.total;
    if (!partial.valid) valid = false;
    selections.push({ ...source, mode: "partial", lines: partial.lines });
  }
  return { selections, total, valid };
}

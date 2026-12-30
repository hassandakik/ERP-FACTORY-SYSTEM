// Only an explicit sign adjusts the quantity shown when the cell gained focus.
export function typedTransferQuantity(raw: string, initial: string): string {
  const value = raw.trim();
  if (!value) return "";
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(value)) return initial;
  const amount = Number(value);
  const relative = /^[+-]/.test(value);
  const total = relative ? (Number(initial) || 0) + amount : amount;
  return Number.isFinite(total) ? String(Math.max(0, total)) : initial;
}

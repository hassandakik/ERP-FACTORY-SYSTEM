/** Submit only changed fields; metadata edits must not resend unchanged protected prices/status. */
export function stockItemEditPayload<T extends object>(original: T, proposed: Partial<T>): Partial<T> {
  const patch: Partial<T> = {};
  for (const key of Object.keys(proposed) as (keyof T)[]) {
    if ((original[key] ?? null) !== (proposed[key] ?? null)) patch[key] = proposed[key];
  }
  return patch;
}

const ENGLISH_REQUIRED_TEXT = {
  code: "Code is required",
  name: "Name is required",
  uom: "Unit of measure is required",
};

/** Screens use `missingStockItemText`, which passes the messages in the user's language. */
export function stockItemRequiredTextError(
  code: string,
  name: string,
  uom: string,
  messages = ENGLISH_REQUIRED_TEXT
): string | null {
  if (!code.trim()) return messages.code;
  if (!name.trim()) return messages.name;
  if (!uom.trim()) return messages.uom;
  return null;
}

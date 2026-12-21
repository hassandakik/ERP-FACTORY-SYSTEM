/** Submit only changed fields; metadata edits must not resend unchanged protected prices/status. */
export function stockItemEditPayload<T extends object>(original: T, proposed: Partial<T>): Partial<T> {
  const patch: Partial<T> = {};
  for (const key of Object.keys(proposed) as (keyof T)[]) {
    if ((original[key] ?? null) !== (proposed[key] ?? null)) patch[key] = proposed[key];
  }
  return patch;
}

export function stockItemRequiredTextError(code: string, name: string, uom: string): string | null {
  if (!code.trim()) return "Code is required";
  if (!name.trim()) return "Name is required";
  if (!uom.trim()) return "Unit of measure is required";
  return null;
}

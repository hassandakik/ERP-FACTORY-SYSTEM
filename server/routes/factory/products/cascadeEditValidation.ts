import { isPrivilegedRole } from "../../../lib/privilegedRoles";
export function cascadeEditError(
  productionPrice: unknown,
  sellingPrice: unknown,
  labelDesignColor: unknown,
  existingColor: unknown,
  role: string
) {
  for (const [field, price] of [
    ["Cost price", productionPrice],
    ["Selling price", sellingPrice],
  ] as const) {
    if (invalidPriceEdit(price)) return { status: 400, message: `${field} must be a valid non-negative number` };
  }
  if (
    labelDesignColor !== undefined &&
    (labelDesignColor || null) !== (existingColor ?? null) &&
    !isPrivilegedRole(role)
  )
    return { status: 403, message: "Only administrators can change the label design color" };
  return null;
}

function invalidPriceEdit(price: unknown) {
  if (price === undefined || price === "") return false;
  if (typeof price !== "string" && typeof price !== "number") return true;
  return !Number.isFinite(Number(price)) || Number(price) < 0 || String(price).trim() === "";
}

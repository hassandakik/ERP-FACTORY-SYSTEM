/** System goods-in-transit controls. User-defined stock accounts are not controls. */
export function isGoodsInTransitControlCode(code: string | null | undefined): boolean {
  const key = (code ?? "").trim().toUpperCase();
  return key === "GOODS_IN_TRANSIT" || /^(?:PCT|IC)-GIT-[1-9]\d*$/.test(key);
}

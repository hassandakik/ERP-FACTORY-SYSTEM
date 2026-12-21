export function isTransferBaleUnit(unit: string) {
  return /^(BL|BLS|BAL|BALE|BALES)$/i.test(unit.trim());
}

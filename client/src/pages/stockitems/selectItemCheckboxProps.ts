/** Accessible name and test id for a stock item's selection checkbox. */
export function selectItemCheckboxProps(item: { id: number; name: string }, testIdPrefix: string) {
  return { "aria-label": `Select ${item.name}`, "data-testid": `${testIdPrefix}-${item.id}` };
}

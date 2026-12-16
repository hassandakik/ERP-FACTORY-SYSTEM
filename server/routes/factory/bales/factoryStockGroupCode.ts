/** ERP stock-group code for a factory category: its own id when known, for a collision-free code. */
export function factoryStockGroupCode(catId: number | undefined, catName: string): string {
  return catId
    ? `FCAT-${catId}`
    : "F-" +
        catName
          .replace(/[^A-Z0-9]/gi, "")
          .substring(0, 10)
          .toUpperCase();
}

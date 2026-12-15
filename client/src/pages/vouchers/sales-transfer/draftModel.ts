import { itemKey, quote, sumDraft, type Catalog, type Draft, type Stock } from "@shared/salesTransferDraft";

export type Quantities = Record<string, string>;
export type Editor = Draft & { quantities: Quantities; requestKey: string };

export function newDraft(data: Catalog): Editor {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  return {
    id: crypto.randomUUID(),
    requestKey: crypto.randomUUID(),
    version: 0,
    number: "",
    supplier: 0,
    properties: data.properties.length === 1 ? data.properties[0].id : 0,
    destination: data.destinations.length === 1 ? data.destinations[0].id : 0,
    entire: null,
    note: "",
    date: local,
    quantities: {},
  };
}

export function allPositive(data: Catalog, location: number) {
  return Object.fromEntries(
    data.inventory
      .filter((s) => s.locationId === location && Number(s.available) > 0)
      .map((s) => [itemKey(s), s.available]),
  );
}

export function calculate(data: Catalog, draft: Editor) {
  const lines = [];
  const amounts: string[] = [];
  const selected: Stock[] = [];
  let invalid = 0;
  for (const row of data.inventory) {
    const quantity = draft.quantities[itemKey(row)];
    if (!quantity) continue;
    selected.push(row);
    const cost = quote(row, quantity);
    if (!cost) {
      invalid++;
      continue;
    }
    if (cost.amount) amounts.push(cost.amount);
    lines.push({
      locationId: row.locationId,
      itemId: row.itemId,
      quantity,
      available: row.available,
      value: row.value,
    });
  }
  const missing = Object.keys(draft.quantities).length - selected.length;
  const whole = draft.entire ? allPositive(data, draft.entire) : null;
  const changed =
    whole &&
    (Object.keys(whole).length !== selected.length ||
      Object.entries(whole).some(([k, v]) => draft.quantities[k] !== v));
  const problem = changed
    ? "The location has changed. Reload all positive stock to review it."
    : missing
      ? "Some saved items are no longer in stock. Remove unavailable rows before saving."
      : invalid
        ? "Review the highlighted quantities or unavailable costs."
        : !lines.length
          ? "Choose at least one positive stock quantity."
          : !draft.supplier || !draft.properties || !draft.destination || !draft.date
            ? "Complete the order details."
            : "";
  return {
    lines,
    selected,
    missing,
    problem,
    changed,
    quantity: sumDraft(
      lines.map((l) => l.quantity),
      3,
    ),
    amount: sumDraft(amounts, 2),
  };
}

export async function exportNegative(data: Catalog, stock: Stock[]) {
  const { columnsFromOperationalRows, exportOperationalWorkbook } = await import("@/lib/operationalExcelExport");
  const rows = stock.map((row) => ({
    Location: data.locations.find((l) => l.id === row.locationId)?.name ?? String(row.locationId),
    Code: row.code,
    Item: row.name,
    Quantity: Number(row.available),
    ...(data.costs ? { Value: row.value ?? "" } : {}),
  }));
  await exportOperationalWorkbook({
    title: "Negative inventory excluded from sales transfer",
    fileName: "Excluded-negative-stock.xlsx",
    currencyCode: data.currency,
    sheets: [{ name: "Negative stock", rows, columns: columnsFromOperationalRows(rows) }],
  });
}

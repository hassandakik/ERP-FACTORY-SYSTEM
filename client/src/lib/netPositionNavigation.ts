interface PositionRow {
  category: string;
  code: string;
  id?: number;
  partyId?: number | null;
  partyKind?: string;
}

function reportDestination(row: PositionRow, properties: boolean) {
  if (row.code === "STOCK_OTW") return properties ? "/properties/tracking" : "/tracking";
  if (row.code === "PREPAID_RENT") {
    return properties ? "/properties/rentals?tab=shops" : "/erp/rental/shops";
  }
  if (properties) return;
  if (row.category === "Inventory") return "/inventory?tab=by-location&view=all-stock";
  if (row.code === "WORKER_LEDGER") return "/payroll?section=advances&tab=advances";
}

function statementDestination(row: PositionRow, companyId: number | undefined, properties: boolean) {
  if (!companyId || !row.partyId || !Number.isSafeInteger(row.partyId) || row.partyId < 1) return;
  const statement = `statementId=${row.partyId}&statementCompany=${companyId}`;
  if (row.partyKind === "supplier") {
    return properties ? `/properties/suppliers?${statement}` : `/parties?tab=suppliers&${statement}`;
  }
  if (!properties && row.partyKind === "employee") return `/payroll?section=employees&${statement}`;
}

export function positionDestination(row: PositionRow, companyId: number | undefined, properties: boolean) {
  const report = row.id ? undefined : reportDestination(row, properties);
  const ledger = row.id ? `${properties ? "/properties" : ""}/ledger-monthly/${row.id}` : undefined;
  return report ?? statementDestination(row, companyId, properties) ?? ledger;
}

export function statementTarget(search: string, companyId: number | undefined) {
  const params = new URLSearchParams(search);
  if (!companyId || params.get("statementCompany") !== String(companyId)) return;
  const id = params.get("statementId");
  if (id && /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id))) return Number(id);
}

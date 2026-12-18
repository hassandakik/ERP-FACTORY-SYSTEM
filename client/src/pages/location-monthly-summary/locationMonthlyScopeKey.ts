export function locationMonthlyScopeKey(input: {
  companyId?: number;
  role?: string | null;
  stockItemId: number;
  locationId: number;
  fromDate: string;
  toDate: string;
}) {
  return `${input.companyId ?? "none"}:${input.role ?? "erp"}:${input.stockItemId}:${input.locationId}:${input.fromDate}:${input.toDate}`;
}

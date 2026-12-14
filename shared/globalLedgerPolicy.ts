/** Only the ordinary ERP, Properties and Supplier Partner workspaces participate. */
export function isGlobalLedgerCompanyType(type: unknown): boolean {
  return type === "erp" || type === "properties" || type === "supplier_partner";
}
export function globalLedgerAccountKey(companyId: number, type: string, accountId: number): string {
  return [companyId, type, accountId].join(":");
}

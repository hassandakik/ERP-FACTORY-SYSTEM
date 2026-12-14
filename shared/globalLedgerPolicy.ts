/** Only the ordinary ERP, Properties and Supplier Partner workspaces participate. */
export function isGlobalLedgerCompanyType(type: unknown): boolean {
  return type === "erp" || type === "properties" || type === "supplier_partner";
}

export function globalLedgerAccountKey(companyId: number, type: string, accountId: number): string {
  return [companyId, type === "fixed-asset" ? "fixedAsset" : type, accountId].join(":");
}

export function parseGlobalLedgerAccountKey(value: unknown) {
  if (typeof value !== "string") return null;
  const match = /^([1-9]\d*):(ledger|supplier|bank|fixedAsset|fixed-asset|employee|customer):([1-9]\d*)$/.exec(value);
  if (!match || match[0] !== value) return null;
  const companyId = Number(match[1]);
  const accountId = Number(match[3]);
  if (!Number.isSafeInteger(companyId) || companyId > 2147483647 ||
      !Number.isSafeInteger(accountId) || accountId > 2147483647) return null;
  const type = match[2] === "fixed-asset" ? "fixedAsset" : match[2];
  return { companyId, type, accountId, key: globalLedgerAccountKey(companyId, type, accountId) };
}

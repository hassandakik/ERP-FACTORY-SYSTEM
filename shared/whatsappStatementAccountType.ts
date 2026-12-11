// Account IDs are only unique within an account family.
export const whatsappStatementAccountTypes = ["ledger", "employee", "bank", "customer", "supplier", "fixed-asset"] as const;
export type WhatsAppStatementAccountType = (typeof whatsappStatementAccountTypes)[number];

export function normalizeWhatsAppStatementAccountType(value: unknown): WhatsAppStatementAccountType | null {
  if (value === undefined) return "ledger"; // legacy callers used ledger IDs
  if (value === "fixedAsset") return "fixed-asset";
  if (value === "bank-account") return "bank";
  return whatsappStatementAccountTypes.find((type) => type === value) ?? null;
}
